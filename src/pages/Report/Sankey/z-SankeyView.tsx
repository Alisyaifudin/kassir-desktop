import { useEffect, useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { Link, useNavigate } from "~/services/route/react";
import type { FlowBucket, FlowLine, ReportTotals } from "~/services/report";
import type { RecordMode } from "~/services/record";
import { formatDate, formatTime, hourOf } from "~/lib/date";
import { hourRangeOf, labelOf, rangeOf } from "~/services/report/period";
import { capitalize, cn } from "~/lib/utils";
import { pageData, type FlowSnapshot, type ReportSnapshot } from "../data";
import { PaneSkeleton } from "../z-Loading";
import { ReportErrorFallback } from "../z-Error";
import { colorForCategory, MODE_COLOR } from "./colors";
import { Sankey, type SankeySelection } from "./z-Sankey";
import { DrillSankey } from "./z-DrillSankey";
import { SankeyCanvas } from "./z-SankeyCanvas";
import { UpButton } from "./z-UpButton";
import type { DrillInputNode } from "./drill-layout";
import { useDrillLines, useHourlyDrill } from "./use-drill";

const MODE_LABEL: Record<RecordMode, string> = {
  incoming: "Masuk",
  outcoming: "Keluar",
};

type DrillPathStep =
  | { kind: "hours"; bucketAt: number }
  | { kind: "lines"; bucketAt: number };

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
  const [expanded, setExpanded] = useState<SankeySelection | null>(null);
  const [path, setPath] = useState<DrillPathStep[]>([]);
  const { totals, range, days, kind } = report;
  const rangeLabel = labelOf(kind, range);

  useEffect(() => {
    setExpanded(null);
    setPath([]);
  }, [range.start, range.end]);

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
    setPath([]);
    setExpanded((current) =>
      current?.kind === "mode" && current.mode === mode
        ? null
        : { kind: "mode", mode },
    );
  }

  function toggleSelection(selection: SankeySelection) {
    setPath([]);
    if (selection.kind === "mode") {
      setExpanded((current) =>
        current?.kind === "mode" && current.mode === selection.mode
          ? null
          : selection,
      );
      return;
    }
    setExpanded((current) =>
      current?.kind === "category" &&
      current.mode === selection.mode &&
      current.categoryId === selection.categoryId
        ? null
        : selection,
    );
  }

  function handleExpand(node: DrillInputNode) {
    const at = node.at;
    const grain = node.grain;
    if (at === undefined || grain === undefined) return;

    if (grain === "day") {
      setPath((current) =>
        current[0]?.kind === "hours" && current[0].bucketAt === at
          ? []
          : [{ kind: "hours", bucketAt: at }],
      );
      return;
    }

    if (flows.grain === "hour") {
      setPath((current) =>
        current[0]?.kind === "lines" && current[0].bucketAt === at
          ? []
          : [{ kind: "lines", bucketAt: at }],
      );
      return;
    }

    setPath((current) => {
      const base = current.filter(
        (step): step is Extract<DrillPathStep, { kind: "hours" }> =>
          step.kind === "hours",
      );
      const last = current[current.length - 1];
      if (last?.kind === "lines" && last.bucketAt === at) return base;
      return [...base, { kind: "lines", bucketAt: at }];
    });
  }

  function goUp() {
    if (path.length === 0) {
      setExpanded(null);
      return;
    }
    setPath((current) => current.slice(0, -1));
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

  const fitKey =
    expanded === null
      ? `main:${range.start}:${range.end}:${kind}:${totals.categories.length}:${totals.incoming}:${totals.outcoming}`
      : `drill:${expanded.kind}:${expanded.mode}:${
          expanded.kind === "category" ? expanded.categoryId : ""
        }:${path.map((step) => `${step.kind}@${step.bucketAt}`).join(",")}:${
          tree.length
        }:${tree[0]?.id ?? ""}:${tree[tree.length - 1]?.id ?? ""}`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-1 pb-2">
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
            fitKey={fitKey}
            label={
              expanded === null
                ? "Diagram aliran kategori laporan"
                : `Rincian ${rootLabel}`
            }
          >
            {expanded === null ? (
              <Sankey totals={totals} expanded={null} onToggle={toggleSelection} />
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
