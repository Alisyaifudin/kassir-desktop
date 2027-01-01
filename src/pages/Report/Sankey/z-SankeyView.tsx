import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "~/services/route/react";
import type { FlowBucket, FlowLine, ReportTotals } from "~/services/report";
import type { RecordMode } from "~/services/record";
import { formatDate, formatTime, hourOf } from "~/lib/date";
import { hourRangeOf, labelOf, rangeOf } from "~/services/report/period";
import { capitalize, cn } from "~/lib/utils";
import { pageData, type FlowSnapshot, type ReportSnapshot } from "../data";
import { PaneSkeleton } from "../z-Loading";
import { ReportErrorFallback } from "../z-Error";
import { colorForCategory, fullRupiah, MODE_COLOR } from "./colors";
import { Sankey, type SankeySelection } from "./z-Sankey";
import type { SankeyFocus } from "./types";
import { DrillSankey } from "./z-DrillSankey";
import {
  SankeyCanvas,
  SANKEY_CAMERA_MS,
  type SankeyCanvasHandle,
  type ScreenRect,
} from "./z-SankeyCanvas";
import { UpButton } from "./z-UpButton";
import { DRILL_NODE_W, layoutDrill, type DrillInputNode } from "./drill-layout";
import {
  layoutSankey,
  sankeyCategoriesFromTotals,
  SANKEY_INCOME_X,
  SANKEY_LEFT_NODE_X,
  SANKEY_NODE_WIDTH as MAIN_NODE_WIDTH,
  SANKEY_OUTCOME_X,
  SANKEY_RIGHT_NODE_X,
} from "./layout";
import { useDrillLines, useHourlyDrill } from "./use-drill";

const MODE_LABEL: Record<RecordMode, string> = {
  incoming: "Masuk",
  outcoming: "Keluar",
};

type DrillPathStep =
  | { kind: "hours"; bucketAt: number }
  | { kind: "lines"; bucketAt: number };

type TransitionPhase =
  | "idle"
  | "zooming"
  | "fading"
  | "morphing"
  | "growing"
  | "draining"
  | "thickening"
  | "zooming-parent"
  | "fading-parent";

const GROW_MS = 200;
const FADE_MS = 80;
const MORPH_MS = SANKEY_CAMERA_MS;
const DRAIN_MS = 220;
const THICKEN_MS = 180;
const ZOOM_OUT_MS = 200;
const FADE_IN_MS = 120;

type DiveState = {
  focus: SankeyFocus;
  oldRect: ScreenRect;
};

type UpState = {
  oldRect: ScreenRect;
  thickRect: ScreenRect;
  targetRect: ScreenRect | null;
  targetAt: number | null;
  targetSelection: SankeySelection | null;
  color: string;
};

function parseSelection(raw: string | null, totals: ReportTotals): SankeySelection | null {
  if (raw === null) return null;
  if (raw === "mode:incoming") return { kind: "mode", mode: "incoming" };
  if (raw === "mode:outcoming") return { kind: "mode", mode: "outcoming" };
  if (!raw.startsWith("category:")) return null;
  const rest = raw.slice("category:".length);
  const separator = rest.indexOf(":");
  if (separator === -1) return null;
  const mode = rest.slice(0, separator);
  if (mode !== "incoming" && mode !== "outcoming") return null;
  const categoryId = rest.slice(separator + 1);
  if (categoryId === "") return null;
  const row = totals.categories.find(
    (category) => category.categoryId === categoryId && category.mode === mode,
  );
  const name =
    row?.categoryName ??
    (categoryId.startsWith("__rounding__")
      ? "Pembulatan"
      : categoryId);
  return { kind: "category", mode, categoryId, name };
}

function selectionParam(selection: SankeySelection): string {
  if (selection.kind === "mode") return `mode:${selection.mode}`;
  return `category:${selection.mode}:${selection.categoryId}`;
}

function epochParam(raw: string | null): number | null {
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function pathFromSearch(
  search: URLSearchParams,
  grain: "hour" | "day",
): DrillPathStep[] {
  const day = epochParam(search.get("drillDay"));
  const hour = epochParam(search.get("drillHour"));
  const steps: DrillPathStep[] = [];
  if (grain === "day") {
    if (day !== null) steps.push({ kind: "hours", bucketAt: day });
    if (day !== null && hour !== null) steps.push({ kind: "lines", bucketAt: hour });
    return steps;
  }
  if (hour !== null) steps.push({ kind: "lines", bucketAt: hour });
  return steps;
}

function hourBinLabel(at: number): string {
  const start = hourOf(at);
  const end = (start + 1) % 24;
  return `${start.toString().padStart(2, "0")}:00–${end
    .toString()
    .padStart(2, "0")}:00`;
}

/**
 * The report's default face: a Sankey of directions to categories, and the same
 * Sankey drilled into one branch when a category (or a direction) is clicked.
 *
 * ```text
 * category -> days -> hours -> lines -> classification
 * ```
 *
 * `Naik` pops one level; at the root it closes the drill and returns to the full
 * Sankey.
 */
export function SankeyView() {
  return (
    <pageData.Gate
      keys={["report", "flows"]}
      pulse={<SankeySkeleton />}
      error={(error) => <ReportErrorFallback error={error} />}
    >
      {({ report, flows }) => <Body report={report} flows={flows} />}
    </pageData.Gate>
  );
}

function Body({ report, flows }: { report: ReportSnapshot; flows: FlowSnapshot }) {
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const reduce = useReducedMotion();
  const canvasRef = useRef<SankeyCanvasHandle>(null);
  const timerRef = useRef<number | null>(null);
  const pendingRef = useRef<(() => void) | null>(null);
  const [phase, setPhase] = useState<TransitionPhase>("idle");
  const [dive, setDive] = useState<DiveState | null>(null);
  const [morphRect, setMorphRect] = useState<ScreenRect | null>(null);
  const [up, setUp] = useState<UpState | null>(null);
  const morphStartedRef = useRef(false);
  const upStartedRef = useRef(false);
  const { totals, range, days, kind } = report;
  const expanded = parseSelection(search.get("dive"), totals);
  const path = expanded === null ? [] : pathFromSearch(search, flows.grain);
  const rangeLabel = labelOf(kind, range);
  const busy = phase !== "idle" && phase !== "growing";
  const rangeKeyRef = useRef(`${range.start}:${range.end}`);

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  const setDrill = useCallback(
    (next: { expanded: SankeySelection | null; path: DrillPathStep[] }) => {
      setSearch(
        (old) => {
          const params = new URLSearchParams(old);
          if (next.expanded === null) {
            params.delete("dive");
            params.delete("drillDay");
            params.delete("drillHour");
            return params;
          }
          params.set("dive", selectionParam(next.expanded));
          const hoursStep = next.path.find(
            (step): step is Extract<DrillPathStep, { kind: "hours" }> =>
              step.kind === "hours",
          );
          const linesStep = next.path.find(
            (step): step is Extract<DrillPathStep, { kind: "lines" }> =>
              step.kind === "lines",
          );
          if (hoursStep === undefined) params.delete("drillDay");
          else params.set("drillDay", hoursStep.bucketAt.toString());
          if (linesStep === undefined) params.delete("drillHour");
          else params.set("drillHour", linesStep.bucketAt.toString());
          return params;
        },
        { replace: true },
      );
    },
    [setSearch],
  );

  useEffect(() => {
    const key = `${range.start}:${range.end}`;
    if (rangeKeyRef.current === key) return;
    rangeKeyRef.current = key;
    clearTimer();
    pendingRef.current = null;
    setPhase("idle");
    setDive(null);
    setMorphRect(null);
    setUp(null);
    if (
      search.has("dive") ||
      search.has("drillDay") ||
      search.has("drillHour")
    ) {
      setDrill({ expanded: null, path: [] });
    }
  }, [range.start, range.end, setDrill, search]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function fallbackFocus(mode: RecordMode): SankeyFocus {
    const x = mode === "incoming" ? SANKEY_INCOME_X : SANKEY_OUTCOME_X;
    const y = 64;
    const height = 220;
    return {
      x: x + MAIN_NODE_WIDTH / 2,
      y: y + height / 2,
      rect: { x, y, width: MAIN_NODE_WIDTH, height },
      label: MODE_LABEL[mode],
      amount: mode === "incoming" ? totals.incoming : totals.outcoming,
      color: MODE_COLOR[mode],
    };
  }

  function startDown(focus: SankeyFocus, apply: () => void) {
    if (busy) return;
    clearTimer();
    if (reduce) {
      apply();
      setPhase("idle");
      return;
    }
    pendingRef.current = apply;
    morphStartedRef.current = false;
    setMorphRect(null);
    setUp(null);
    setPhase("zooming");
    canvasRef.current?.focusOn({ x: focus.x, y: focus.y });
    const oldRect = canvasRef.current?.worldRectToScreen(focus.rect);
    setDive({
      focus,
      oldRect: oldRect ?? {
        x: 0,
        y: 0,
        width: focus.rect.width,
        height: focus.rect.height,
      },
    });
    timerRef.current = window.setTimeout(() => {
      setPhase("fading");
      timerRef.current = window.setTimeout(() => {
        pendingRef.current?.();
        pendingRef.current = null;
        setPhase("morphing");
      }, FADE_MS);
    }, SANKEY_CAMERA_MS);
  }

  const incomplete = totals.unclassified + totals.stale;
  const firstIncomplete = days.find(
    (row) => row.unclassified > 0 || row.stale > 0,
  );
  const firstIncompleteDay = firstIncomplete?.day ?? range.start;

  const hoursStep =
    path.find(
      (step): step is Extract<DrillPathStep, { kind: "hours" }> =>
        step.kind === "hours",
    ) ?? null;
  const topStep = path[path.length - 1] ?? null;
  const linesStep = topStep?.kind === "lines" ? topStep : null;
  const refreshKey = `${totals.lines}:${totals.incoming}:${totals.outcoming}:${totals.unclassified}:${totals.stale}:${totals.categories.length}`;
  const hourly = useHourlyDrill(
    hoursStep === null ? null : rangeOf("day", hoursStep.bucketAt),
    expanded,
    refreshKey,
  );
  const lineResult = useDrillLines(
    linesStep === null ? null : hourRangeOf(linesStep.bucketAt),
    expanded,
    refreshKey,
  );

  function toggleMode(mode: RecordMode) {
    if (busy) return;
    if (expanded?.kind === "mode" && expanded.mode === mode) {
      goUp();
      return;
    }
    startDown(fallbackFocus(mode), () => {
      setDrill({ expanded: { kind: "mode", mode }, path: [] });
    });
  }

  function toggleSelection(selection: SankeySelection, focus?: SankeyFocus) {
    if (busy) return;
    if (selection.kind === "mode") {
      toggleMode(selection.mode);
      return;
    }
    const same =
      expanded?.kind === "category" &&
      expanded.mode === selection.mode &&
      expanded.categoryId === selection.categoryId;
    if (same) {
      goUp();
      return;
    }
    startDown(
      focus ?? {
        x: 500,
        y: 300,
        rect: { x: 492, y: 260, width: 16, height: 80 },
        label: selection.name,
        amount: 0,
        color: colorForCategory(selection.categoryId),
      },
      () => {
        setDrill({ expanded: selection, path: [] });
      },
    );
  }

  function handleExpand(node: DrillInputNode, focus: SankeyFocus) {
    if (busy || expanded === null) return;
    const at = node.at;
    const grain = node.grain;
    if (at === undefined || grain === undefined) return;

    if (grain === "day") {
      startDown(focus, () => {
        const nextPath: DrillPathStep[] =
          path[0]?.kind === "hours" && path[0].bucketAt === at
            ? []
            : [{ kind: "hours", bucketAt: at }];
        setDrill({ expanded, path: nextPath });
      });
      return;
    }

    if (flows.grain === "hour") {
      startDown(focus, () => {
        const nextPath: DrillPathStep[] =
          path[0]?.kind === "lines" && path[0].bucketAt === at
            ? []
            : [{ kind: "lines", bucketAt: at }];
        setDrill({ expanded, path: nextPath });
      });
      return;
    }

    startDown(focus, () => {
      const base = path.filter(
        (step): step is Extract<DrillPathStep, { kind: "hours" }> =>
          step.kind === "hours",
      );
      const last = path[path.length - 1];
      const nextPath: DrillPathStep[] =
        last?.kind === "lines" && last.bucketAt === at
          ? base
          : [...base, { kind: "lines", bucketAt: at }];
      setDrill({ expanded, path: nextPath });
    });
  }

  function goUp() {
    if (busy || expanded === null) return;
    clearTimer();
    const hasPath = path.length > 0;
    const dropped = hasPath ? path[path.length - 1] : null;
    const nextPath = hasPath ? path.slice(0, -1) : [];
    const nextExpanded = hasPath ? expanded : null;
    const apply = () => {
      setDrill({ expanded: nextExpanded, path: nextPath });
    };
    if (reduce) {
      apply();
      setPhase("idle");
      return;
    }
    const layout = layoutDrill(tree);
    const canvas = canvasRef.current;
    const oldWorld = {
      x: layout.root.x,
      y: layout.root.y,
      width: DRILL_NODE_W,
      height: Math.max(layout.root.height, 2),
    };
    const oldRect = canvas?.worldRectToScreen(oldWorld) ?? {
      x: 0,
      y: 0,
      width: DRILL_NODE_W,
      height: 80,
    };
    pendingRef.current = apply;
    upStartedRef.current = false;
    setDive(null);
    setMorphRect(null);
    setUp({
      oldRect,
      thickRect: oldRect,
      targetRect: null,
      targetAt: dropped?.bucketAt ?? null,
      targetSelection: nextExpanded === null ? expanded : null,
      color: subjectColor,
    });
    setPhase("draining");
    timerRef.current = window.setTimeout(() => {
      pendingRef.current?.();
      pendingRef.current = null;
      setPhase("thickening");
    }, DRAIN_MS);
  }

  function openLine(line: FlowLine) {
    if (linesStep === null) return;
    const day = rangeOf("day", linesStep.bucketAt).start;
    const hour = hourOf(linesStep.bucketAt);
    const params = new URLSearchParams({
      time: day.toString(),
      hour: hour.toString(),
      selected: line.recordId,
    });
    navigate(`/report/classification?${params.toString()}`, { behavior: "push" });
  }

  const rootBuckets =
    expanded === null
      ? []
      : expanded.kind === "mode"
        ? bucketsOfMode(flows, expanded.mode)
        : categoryBuckets(flows, expanded.categoryId, expanded.mode);
  const positiveRoot = rootBuckets
    .filter((bucket) => bucket.total > 0)
    .sort((a, b) => a.at - b.at);
  const subjectTotal = rootBuckets.reduce((sum, bucket) => sum + bucket.total, 0);

  const subjectName =
    expanded === null
      ? ""
      : expanded.kind === "mode"
        ? MODE_LABEL[expanded.mode]
        : expanded.name;
  const subjectSublabel =
    expanded?.kind === "category" ? MODE_LABEL[expanded.mode] : "";
  const subjectColor =
    expanded === null
      ? MODE_COLOR.incoming
      : expanded.kind === "mode"
        ? MODE_COLOR[expanded.mode]
        : colorForCategory(expanded.categoryId);

  const lineToNode = (line: FlowLine): DrillInputNode => ({
    id: `line:${line.recordId}:${line.lineId}`,
    label: line.name,
    sublabel: `${formatTime(line.at)} · ${capitalize(line.cashier)}`,
    amount: line.amount,
    line,
    children: [],
  });

  const bucketToNode = (bucket: FlowBucket, grain: "hour" | "day"): DrillInputNode => ({
    id: `${grain}:${bucket.at}`,
    label: grain === "hour" ? hourBinLabel(bucket.at) : formatDate(bucket.at, "long"),
    sublabel: `${bucket.records} rekaman`,
    amount: bucket.total,
    at: bucket.at,
    grain,
    children: [],
  });

  // The diagram always shows one level: the current focus on the left and its
  // immediate children on the right. Clicking a child makes that child the new
  // focus and replaces the whole diagram with its own branches.
  const dayBucket =
    hoursStep === null
      ? undefined
      : rootBuckets.find((bucket) => bucket.at === hoursStep.bucketAt);
  const hourBucket =
    linesStep === null
      ? undefined
      : flows.grain === "hour"
        ? rootBuckets.find((bucket) => bucket.at === linesStep.bucketAt)
        : hourly.data.find((bucket) => bucket.at === linesStep.bucketAt);

  const tree: DrillInputNode[] = (() => {
    if (expanded === null) return [];
    if (linesStep !== null) return lineResult.data.map(lineToNode);
    if (hoursStep !== null) {
      return hourly.data
        .filter((bucket) => bucket.total > 0)
        .sort((a, b) => a.at - b.at)
        .map((bucket) => bucketToNode(bucket, "hour"));
    }
    return positiveRoot.map((bucket) => bucketToNode(bucket, flows.grain));
  })();

  const rootAmount =
    linesStep !== null
      ? (hourBucket?.total ?? tree.reduce((sum, node) => sum + node.amount, 0))
      : hoursStep !== null
        ? (dayBucket?.total ?? tree.reduce((sum, node) => sum + node.amount, 0))
        : subjectTotal;
  const rootLabel =
    expanded === null
      ? ""
      : linesStep !== null
        ? `${subjectName} · ${hourBinLabel(linesStep.bucketAt)}`
        : hoursStep !== null
          ? `${subjectName} · ${formatDate(hoursStep.bucketAt, "short")}`
          : subjectName;

  useEffect(() => {
    if (phase !== "morphing" || morphStartedRef.current) return;
    if (expanded === null) return;
    if (hourly.loading || lineResult.loading) return;
    morphStartedRef.current = true;
    const layout = layoutDrill(tree);
    const canvas = canvasRef.current;
    const fit = canvas?.fitViewFor(layout.width, layout.height) ?? null;
    if (canvas !== null && fit !== null && layout.root.height > 0) {
      const scale = fit.scale;
      setMorphRect({
        x: fit.x + layout.root.x * scale,
        y: fit.y + layout.root.y * scale,
        width: DRILL_NODE_W * scale,
        height: layout.root.height * scale,
      });
      canvas.animateToFit(layout.width, layout.height, MORPH_MS);
    } else {
      setMorphRect(null);
      canvas?.animateToFit(layout.width, layout.height, MORPH_MS);
    }
    timerRef.current = window.setTimeout(() => {
      setPhase("growing");
      setMorphRect(null);
      timerRef.current = window.setTimeout(() => {
        setPhase("idle");
        setDive(null);
        timerRef.current = null;
      }, GROW_MS);
    }, MORPH_MS);
  }, [phase, expanded, tree, hourly.loading, lineResult.loading, hourly.data, lineResult.data]);

  useEffect(() => {
    if (phase !== "thickening" || up === null || upStartedRef.current) return;
    upStartedRef.current = true;
    let layoutWidth = 0;
    let layoutHeight = 0;
    let targetWorld: ScreenRect | null = null;

    if (expanded === null) {
      const layout = layoutSankey(sankeyCategoriesFromTotals(totals));
      layoutWidth = layout.width;
      layoutHeight = layout.height;
      const selection = up.targetSelection;
      if (selection?.kind === "mode") {
        const node =
          selection.mode === "incoming"
            ? layout.midNodes?.masuk
            : layout.midNodes?.keluar;
        if (node !== undefined) {
          targetWorld = {
            x:
              selection.mode === "incoming"
                ? SANKEY_INCOME_X
                : SANKEY_OUTCOME_X,
            y: node.y,
            width: MAIN_NODE_WIDTH,
            height: Math.max(node.height, 2),
          };
        }
      } else if (selection?.kind === "category") {
        const left = selection.mode === "incoming";
        const node = left
          ? layout.leftNodes.find((candidate) => candidate.colorId === selection.categoryId)
          : layout.rightNodes.find((candidate) => candidate.colorId === selection.categoryId);
        if (node !== undefined) {
          targetWorld = {
            x: left ? SANKEY_LEFT_NODE_X : SANKEY_RIGHT_NODE_X,
            y: node.y,
            width: MAIN_NODE_WIDTH,
            height: Math.max(node.height, 2),
          };
        }
      }
    } else {
      const layout = layoutDrill(tree);
      layoutWidth = layout.width;
      layoutHeight = layout.height;
      const node =
        up.targetAt !== null
          ? layout.nodes.find((candidate) => candidate.at === up.targetAt)
          : undefined;
      targetWorld =
        node !== undefined
          ? {
              x: node.x,
              y: node.y,
              width: DRILL_NODE_W,
              height: Math.max(node.height, 2),
            }
          : {
              x: layout.root.x,
              y: layout.root.y,
              width: DRILL_NODE_W,
              height: Math.max(layout.root.height, 2),
            };
    }

    const canvas = canvasRef.current;
    const fit = canvas?.fitViewFor(layoutWidth, layoutHeight) ?? null;
    const targetScreen: ScreenRect | null =
      fit !== null && targetWorld !== null
        ? {
            x: fit.x + targetWorld.x * fit.scale,
            y: fit.y + targetWorld.y * fit.scale,
            width: targetWorld.width * fit.scale,
            height: targetWorld.height * fit.scale,
          }
        : null;
    const center =
      targetWorld === null
        ? null
        : {
            x: targetWorld.x + targetWorld.width / 2,
            y: targetWorld.y + targetWorld.height / 2,
          };
    const heightLimited =
      targetWorld !== null && targetWorld.height > 0
        ? up.oldRect.height / targetWorld.height
        : 4;
    const zoomScale =
      fit === null
        ? 1
        : Math.min(
            Math.max(fit.scale * 3, 1.4),
            4,
            Math.max(heightLimited, Math.min(fit.scale, 1.4)),
          );
    const zoomView =
      center !== null ? (canvas?.centeredViewFor(center, zoomScale) ?? null) : null;
    const thickRect =
      zoomView !== null && targetWorld !== null
        ? {
            x: zoomView.x + targetWorld.x * zoomView.scale,
            y: zoomView.y + targetWorld.y * zoomView.scale,
            width: targetWorld.width * zoomView.scale,
            height: targetWorld.height * zoomView.scale,
          }
        : up.oldRect;
    setUp((current) =>
      current === null
        ? current
        : { ...current, thickRect, targetRect: targetScreen },
    );
    if (zoomView !== null) canvas?.animateToView(zoomView, THICKEN_MS);
    timerRef.current = window.setTimeout(() => {
      setPhase("zooming-parent");
      canvas?.animateToFit(layoutWidth, layoutHeight, ZOOM_OUT_MS);
      timerRef.current = window.setTimeout(() => {
        setPhase("fading-parent");
        timerRef.current = window.setTimeout(() => {
          setPhase("idle");
          setUp(null);
          timerRef.current = null;
        }, FADE_IN_MS);
      }, ZOOM_OUT_MS);
    }, THICKEN_MS);
  }, [phase, expanded, tree, totals, up]);

  const fitKey =
    expanded === null
      ? `main:${range.start}:${range.end}:${kind}:${totals.categories.length}:${totals.incoming}:${totals.outcoming}`
      : `drill:${expanded.kind}:${expanded.mode}:${
          expanded.kind === "category" ? expanded.categoryId : ""
        }:${path.map((step) => `${step.kind}@${step.bucketAt}`).join(",")}:${
          tree.length
        }:${tree[0]?.id ?? ""}:${tree[tree.length - 1]?.id ?? ""}`;
  const entering: "grow" | "fade-in" | null =
    phase === "growing"
      ? "grow"
      : phase === "fading-parent"
        ? "fade-in"
        : null;
  const fading = phase === "fading";
  const draining = phase === "draining";
  const hideDiagram =
    phase === "morphing" ||
    phase === "thickening" ||
    phase === "zooming-parent";

  const morphScale =
    morphRect !== null && morphRect.width > 0 ? morphRect.width / DRILL_NODE_W : 1;
  const overlayRect = morphRect ?? dive?.oldRect ?? null;
  const diveOverlay =
    dive !== null && (phase === "fading" || phase === "morphing") && overlayRect !== null ? (
      <div className="pointer-events-none absolute inset-0 z-10">
        <div
          className="absolute rounded-[4px]"
          style={{
            left: overlayRect.x,
            top: overlayRect.y,
            width: overlayRect.width,
            height: overlayRect.height,
            backgroundColor: dive.focus.color,
            transition: `left ${MORPH_MS}ms cubic-bezier(0.22,1,0.36,1), top ${MORPH_MS}ms cubic-bezier(0.22,1,0.36,1), width ${MORPH_MS}ms cubic-bezier(0.22,1,0.36,1), height ${MORPH_MS}ms cubic-bezier(0.22,1,0.36,1)`,
          }}
        />
        {phase === "morphing" && morphRect !== null ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, delay: (MORPH_MS * 0.35) / 1000, ease: "easeOut" }}
            className="absolute flex flex-col items-end overflow-hidden whitespace-nowrap text-right"
            style={{
              left: Math.max(4, morphRect.x - 12 * morphScale - 190 * morphScale),
              top: morphRect.y + morphRect.height / 2 - 18 * morphScale,
              width: 190 * morphScale,
            }}
          >
            <span
              className="font-bold text-foreground"
              style={{ fontSize: 14 * morphScale, lineHeight: 1.2 }}
            >
              {rootLabel}
            </span>
            <span
              className="tabular-nums text-muted-foreground"
              style={{ fontSize: 12 * morphScale, lineHeight: 1.2 }}
            >
              {fullRupiah(rootAmount)}
            </span>
          </motion.div>
        ) : null}
      </div>
    ) : null;

  const upActive =
    up !== null &&
    (phase === "draining" ||
      phase === "thickening" ||
      phase === "zooming-parent" ||
      phase === "fading-parent");
  const upBarRect =
    up === null
      ? null
      : phase === "draining"
        ? up.oldRect
        : phase === "thickening"
          ? up.thickRect
          : (up.targetRect ?? up.thickRect);
  const upTransitionMs =
    phase === "thickening"
      ? THICKEN_MS
      : phase === "zooming-parent"
        ? ZOOM_OUT_MS
        : 0;
  const upOverlay =
    up !== null && upActive && upBarRect !== null ? (
      <div className="pointer-events-none absolute inset-0 z-10">
        <div
          className="absolute rounded-[4px]"
          style={{
            left: upBarRect.x,
            top: upBarRect.y,
            width: upBarRect.width,
            height: upBarRect.height,
            backgroundColor: up.color,
            transition:
              upTransitionMs > 0
                ? `left ${upTransitionMs}ms cubic-bezier(0.22,1,0.36,1), top ${upTransitionMs}ms cubic-bezier(0.22,1,0.36,1), width ${upTransitionMs}ms cubic-bezier(0.22,1,0.36,1), height ${upTransitionMs}ms cubic-bezier(0.22,1,0.36,1)`
                : "none",
          }}
        />
      </div>
    ) : null;

  return (
    <div
      data-sankey-phase={phase}
      className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-1 pb-2"
    >
      {incomplete > 0 ? (
        <div className="flex shrink-0 items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {totals.unclassified > 0
                ? `${totals.unclassified} baris belum diklasifikasi.`
                : null}
              {totals.unclassified > 0 && totals.stale > 0 ? " " : null}
              {totals.stale > 0
                ? `${totals.stale} baris berubah setelah diklasifikasi.`
                : null}
            </p>
            <Link
              to={`/report/classification?time=${firstIncompleteDay}`}
              behavior="push"
              className="mt-0.5 inline-block text-xs font-semibold underline underline-offset-4"
            >
              Buka klasifikasi
            </Link>
          </div>
        </div>
      ) : null}

      <section className="flex min-h-0 flex-1 flex-col gap-2 rounded-xl border bg-card p-3">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-bold">Alur kategori</h2>
            <p className="text-xs text-muted-foreground">
              {rangeLabel} ·{" "}
              {expanded === null
                ? "klik kategori atau Masuk/Keluar untuk memperdalam."
                : (() => {
                    const parts = [
                      `${subjectName}${
                        subjectSublabel === "" ? "" : ` (${subjectSublabel})`
                      }`,
                    ];
                    if (hoursStep !== null) {
                      parts.push(formatDate(hoursStep.bucketAt, "long"));
                    }
                    if (linesStep !== null) {
                      parts.push(hourBinLabel(linesStep.bucketAt));
                    }
                    return `Rincian ${parts.join(" · ")}.`;
                  })()}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {expanded === null ? null : <UpButton onUp={goUp} />}
            {(["incoming", "outcoming"] as const).map((mode) => {
              const active = expanded?.kind === "mode" && expanded.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleMode(mode)}
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: MODE_COLOR[mode] }}
                  />
                  {MODE_LABEL[mode]}
                  {active ? (
                    <ChevronUp className="size-4" />
                  ) : (
                    <ChevronDown className="size-4" />
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {expanded === null && !hasFlows(totals) ? (
          <div className="flex min-h-[280px] flex-1 flex-col items-center justify-center gap-1 text-center">
            <p className="text-base font-semibold">Belum ada alur</p>
            <p className="text-sm text-muted-foreground">
              Belum ada kategori yang terpakai pada {rangeLabel}.
            </p>
          </div>
        ) : (
          <SankeyCanvas
            ref={canvasRef}
            fitKey={fitKey}
            autoFit={
              phase !== "morphing" && phase !== "zooming-parent"
            }
            overlay={
              <>
                {diveOverlay}
                {upOverlay}
              </>
            }
            label={
              expanded === null
                ? "Diagram aliran kategori laporan"
                : `Rincian ${rootLabel}`
            }
          >
            {hideDiagram ? null : expanded === null ? (
              <Sankey
                totals={totals}
                expanded={null}
                onToggle={toggleSelection}
                entering={entering === "fade-in" ? "fade-in" : null}
                fading={fading}
              />
            ) : (
              <DrillSankey
                root={{
                  label: rootLabel,
                  sublabel: subjectSublabel,
                  amount: rootAmount,
                }}
                tree={tree}
                color={subjectColor}
                loading={hourly.loading || lineResult.loading}
                error={hourly.error ?? lineResult.error}
                onExpand={handleExpand}
                onOpenLine={openLine}
                onUp={goUp}
                entering={entering}
                draining={draining}
                fading={fading}
              />
            )}
          </SankeyCanvas>
        )}
      </section>
    </div>
  );
}

function hasFlows(totals: ReportTotals): boolean {
  return (
    totals.categories.some((row) => row.total > 0) ||
    totals.incomingRounding > 0 ||
    totals.outcomingRounding > 0
  );
}

function bucketsOfMode(flows: FlowSnapshot, mode: RecordMode): FlowBucket[] {
  return mode === "incoming" ? flows.incoming : flows.outcoming;
}

function categoryBuckets(
  flows: FlowSnapshot,
  categoryId: string,
  mode: RecordMode,
): FlowBucket[] {
  return flows.byCategory
    .filter((bucket) => bucket.categoryId === categoryId && bucket.mode === mode)
    .map((bucket) => ({
      at: bucket.at,
      total: bucket.total,
      records: bucket.records,
      lines: 0,
    }));
}

export function SankeySkeleton() {
  return <PaneSkeleton />;
}
