import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "~/lib/utils";
import type { ReportTotals } from "~/services/report";
import type { RecordMode } from "~/services/record";
import type { SankeyFocus } from "./types";
import {
  colorForSideNode,
  fullRupiah,
  MODE_COLOR,
  TRANSFER_FROM,
  TRANSFER_TO,
  truncateLabel,
} from "./colors";
import {
  layoutSankey,
  sankeyCategoriesFromTotals,
  SANKEY_INCOME_X,
  SANKEY_LEFT_LABEL_X,
  SANKEY_LEFT_NODE_X,
  SANKEY_NODE_WIDTH,
  SANKEY_OUTCOME_X,
  SANKEY_RIGHT_LABEL_X,
  SANKEY_RIGHT_NODE_X,
  type SankeyLink,
  type SankeyMidNode,
  type SankeyMode,
} from "./layout";

const MODE_LABEL: Record<SankeyMode, string> = {
  incoming: "Masuk",
  outcoming: "Keluar",
};

/** What the expansion panel is showing: a whole direction or one category. */
export type SankeySelection =
  | { kind: "mode"; mode: RecordMode }
  | { kind: "category"; mode: RecordMode; categoryId: string; name: string };

function ribbonPath(
  x1: number,
  y1a: number,
  y1b: number,
  x2: number,
  y2a: number,
  y2b: number,
): string {
  const bend = (x2 - x1) * 0.45;
  const c1 = x1 + bend;
  const c2 = x2 - bend;
  return [
    `M ${x1} ${y1a}`,
    `C ${c1} ${y1a}, ${c2} ${y2a}, ${x2} ${y2a}`,
    `L ${x2} ${y2b}`,
    `C ${c2} ${y2b}, ${c1} ${y1b}, ${x1} ${y1b}`,
    "Z",
  ].join(" ");
}

function linkGeometry(link: SankeyLink) {
  if (link.kind === "source" || link.kind === "external") {
    return {
      x1: SANKEY_LEFT_NODE_X + SANKEY_NODE_WIDTH,
      x2: link.kind === "external" ? SANKEY_OUTCOME_X : SANKEY_INCOME_X,
    };
  }
  if (link.kind === "transfer") {
    return {
      x1: SANKEY_INCOME_X + SANKEY_NODE_WIDTH,
      x2: SANKEY_OUTCOME_X,
    };
  }
  if (link.kind === "remaining") {
    return {
      x1: SANKEY_INCOME_X + SANKEY_NODE_WIDTH,
      x2: SANKEY_OUTCOME_X,
    };
  }
  return {
    x1: SANKEY_OUTCOME_X + SANKEY_NODE_WIDTH,
    x2: SANKEY_RIGHT_NODE_X,
  };
}

/**
 * The Sankey itself: income categories collect into `Masuk`, which flows into
 * `Keluar`, which pays the expense categories.
 *
 * A deficit adds an `Eksternal` income source so the two aggregates stay the same
 * width; a surplus adds a `Sisa` expense target. Clicking either aggregate (or the
 * matching chip above the chart) expands that direction's time distribution.
 * Category labels sit in slots computed by `layout.ts`, so labels never collide.
 */
export function Sankey({
  totals,
  expanded,
  onToggle,
  entering = null,
  fading = false,
  hidden = false,
}: {
  totals: ReportTotals;
  expanded: SankeySelection | null;
  onToggle: (selection: SankeySelection, focus?: SankeyFocus) => void;
  /** Shown after going up the tree: zoom out and fade in. */
  entering?: "zoom-out" | "fade-in" | null;
  /** Part of a dive transition: fade the old diagram out. */
  fading?: boolean;
  /** Rendered for measurement during an up transition, not shown. */
  hidden?: boolean;
}) {
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState<string | null>(null);

  const categories = useMemo(() => sankeyCategoriesFromTotals(totals), [totals]);

  const layout = useMemo(() => layoutSankey(categories), [categories]);

  if (layout.midNodes === null) {
    return null;
  }

  const { masuk, keluar } = layout.midNodes;
  const leftById = new Map(layout.leftNodes.map((node) => [node.id, node] as const));
  const rightById = new Map(layout.rightNodes.map((node) => [node.id, node] as const));
  const remainingNode = layout.remainingNode;

  function linkColor(link: SankeyLink): string {
    if (link.kind === "source" || link.kind === "external") {
      const node = leftById.get(link.fromId);
      return node === undefined ? TRANSFER_FROM : colorForSideNode(node);
    }
    if (link.kind === "remaining") {
      return remainingNode === null ? TRANSFER_TO : colorForSideNode(remainingNode);
    }
    if (link.kind === "target") {
      const node = rightById.get(link.toId);
      return node === undefined ? TRANSFER_TO : colorForSideNode(node);
    }
    return "url(#sankey-transfer)";
  }

  function linkDimmed(link: SankeyLink): boolean {
    if (hovered === null) return false;
    if (link.kind === "source") return hovered !== link.fromId && hovered !== "masuk";
    if (link.kind === "external") return hovered !== link.fromId && hovered !== "keluar";
    if (link.kind === "remaining") return hovered !== link.toId && hovered !== "masuk";
    if (link.kind === "target") return hovered !== link.toId && hovered !== "keluar";
    return false;
  }

  return (
    <motion.div
      className="w-fit"
      aria-hidden={hidden || undefined}
      style={{
        width: layout.width,
        transformOrigin: "50% 50%",
        visibility: hidden ? "hidden" : "visible",
      }}
      initial={
        reduce
          ? false
          : entering === "zoom-out"
            ? { opacity: 0, scaleX: 1.12, scaleY: 1.12 }
            : entering === "fade-in"
              ? { opacity: 0 }
              : false
      }
      animate={{ opacity: fading ? 0 : 1, scaleX: 1, scaleY: 1 }}
      transition={{
        duration: reduce
          ? 0
          : fading
            ? 0.14
            : entering === "zoom-out"
              ? 0.34
              : entering === "fade-in"
                ? 0.12
                : 0,
        ease: fading ? "easeIn" : "easeOut",
      }}
    >
      <svg
      width={layout.width}
      height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="block select-none"
      role="img"
      aria-label="Diagram aliran kategori laporan"
    >
        <defs>
          <linearGradient id="sankey-transfer" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={TRANSFER_FROM} />
            <stop offset="100%" stopColor={TRANSFER_TO} />
          </linearGradient>
        </defs>

        {layout.links.map((link) => {
          const geometry = linkGeometry(link);
          const dimmed = linkDimmed(link);
          return (
            <path
              key={`${link.kind}:${link.fromId}:${link.toId}`}
              d={ribbonPath(
                geometry.x1,
                link.sourceY0,
                link.sourceY1,
                geometry.x2,
                link.targetY0,
                link.targetY1,
              )}
              fill={linkColor(link)}
              className={cn(
                "transition-opacity duration-150",
                link.kind === "transfer" ? "opacity-45" : dimmed ? "opacity-10" : "opacity-40",
              )}
            />
          );
        })}

        {layout.leftNodes.map((node) => {
          const color = colorForSideNode(node);
          const dimmed = hovered !== null && hovered !== node.id && hovered !== "masuk";
          const clickable = node.synthetic === null;
          const active =
            expanded?.kind === "category" &&
            expanded.mode === "incoming" &&
            expanded.categoryId === node.colorId;
          return (
            <g
              key={node.id}
              {...(clickable
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-pressed": active,
                    "aria-label": `${node.name} ${fullRupiah(node.amount)}, ${
                      active ? "tutup distribusi" : "lihat distribusi"
                    }`,
                    onClick: () =>
                      onToggle(
                        {
                          kind: "category",
                          mode: "incoming",
                          categoryId: node.colorId,
                          name: node.name,
                        },
                        {
                          x: SANKEY_LEFT_NODE_X + SANKEY_NODE_WIDTH / 2,
                          y: node.centerY,
                          rect: {
                            x: SANKEY_LEFT_NODE_X,
                            y: node.y,
                            width: SANKEY_NODE_WIDTH,
                            height: Math.max(node.height, 2),
                          },
                          label: node.name,
                          amount: node.amount,
                          color,
                        },
                      ),
                    onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      onToggle(
                        {
                          kind: "category",
                          mode: "incoming",
                          categoryId: node.colorId,
                          name: node.name,
                        },
                        {
                          x: SANKEY_LEFT_NODE_X + SANKEY_NODE_WIDTH / 2,
                          y: node.centerY,
                          rect: {
                            x: SANKEY_LEFT_NODE_X,
                            y: node.y,
                            width: SANKEY_NODE_WIDTH,
                            height: Math.max(node.height, 2),
                          },
                          label: node.name,
                          amount: node.amount,
                          color,
                        },
                      );
                    },
                  }
                : {})}
              onMouseEnter={() => setHovered(node.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "transition-opacity duration-150",
                clickable && "cursor-pointer outline-none",
                dimmed ? "opacity-35" : "opacity-100",
              )}
            >
              <title>
                {node.name}
                {"\n"}Masuk {fullRupiah(node.amount)}
              </title>
              {active ? (
                <rect
                  x={SANKEY_LEFT_NODE_X - 4}
                  y={node.y - 4}
                  width={SANKEY_NODE_WIDTH + 8}
                  height={Math.max(node.height + 8, 12)}
                  rx={5}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  className="opacity-50"
                />
              ) : null}
              <rect
                x={SANKEY_LEFT_NODE_X}
                y={node.y}
                width={SANKEY_NODE_WIDTH}
                height={Math.max(node.height, 2)}
                rx={4}
                fill={color}
              />
              <text
                x={SANKEY_LEFT_LABEL_X}
                y={node.centerY - 2}
                textAnchor="end"
                className="fill-foreground text-sm font-semibold"
              >
                {truncateLabel(node.name, 22)}
              </text>
              <text
                x={SANKEY_LEFT_LABEL_X}
                y={node.centerY + 14}
                textAnchor="end"
                className="fill-muted-foreground text-xs tabular-nums"
              >
                {fullRupiah(node.amount)} ·{" "}
                {(
                  (node.amount / Math.max(layout.incomingTotal, 1)) * 100
                ).toFixed(node.amount / Math.max(layout.incomingTotal, 1) >= 0.1 ? 0 : 1)}%
              </text>
            </g>
          );
        })}

        {layout.rightNodes.map((node) => {
          const color = colorForSideNode(node);
          const dimmed = hovered !== null && hovered !== node.id && hovered !== "keluar";
          const share = node.amount / Math.max(layout.outcomingTotal, 1);
          const percent = `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%`;
          const active =
            expanded?.kind === "category" &&
            expanded.mode === "outcoming" &&
            expanded.categoryId === node.colorId;
          return (
            <g
              key={node.id}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={`${node.name} ${fullRupiah(node.amount)}, ${
                active ? "tutup distribusi" : "lihat distribusi"
              }`}
              onClick={() =>
                onToggle(
                  {
                    kind: "category",
                    mode: "outcoming",
                    categoryId: node.colorId,
                    name: node.name,
                  },
                  {
                    x: SANKEY_RIGHT_NODE_X + SANKEY_NODE_WIDTH / 2,
                    y: node.centerY,
                    rect: {
                      x: SANKEY_RIGHT_NODE_X,
                      y: node.y,
                      width: SANKEY_NODE_WIDTH,
                      height: Math.max(node.height, 2),
                    },
                    label: node.name,
                    amount: node.amount,
                    color,
                  },
                )
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                onToggle(
                  {
                    kind: "category",
                    mode: "outcoming",
                    categoryId: node.colorId,
                    name: node.name,
                  },
                  {
                    x: SANKEY_RIGHT_NODE_X + SANKEY_NODE_WIDTH / 2,
                    y: node.centerY,
                    rect: {
                      x: SANKEY_RIGHT_NODE_X,
                      y: node.y,
                      width: SANKEY_NODE_WIDTH,
                      height: Math.max(node.height, 2),
                    },
                    label: node.name,
                    amount: node.amount,
                    color,
                  },
                );
              }}
              onMouseEnter={() => setHovered(node.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn(
                "cursor-pointer outline-none transition-opacity duration-150",
                dimmed ? "opacity-35" : "opacity-100",
              )}
            >
              <title>
                {node.name}
                {"\n"}Keluar {fullRupiah(node.amount)}
              </title>
              {active ? (
                <rect
                  x={SANKEY_RIGHT_NODE_X - 4}
                  y={node.y - 4}
                  width={SANKEY_NODE_WIDTH + 8}
                  height={Math.max(node.height + 8, 12)}
                  rx={5}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  className="opacity-50"
                />
              ) : null}
              <rect
                x={SANKEY_RIGHT_NODE_X}
                y={node.y}
                width={SANKEY_NODE_WIDTH}
                height={Math.max(node.height, 2)}
                rx={4}
                fill={color}
              />
              <text
                x={SANKEY_RIGHT_LABEL_X}
                y={node.centerY - 2}
                className="fill-foreground text-sm font-semibold"
              >
                {truncateLabel(node.name)}
              </text>
              <text
                x={SANKEY_RIGHT_LABEL_X}
                y={node.centerY + 14}
                className="fill-muted-foreground text-xs tabular-nums"
              >
                {fullRupiah(node.amount)} · {percent}
              </text>
            </g>
          );
        })}

        {remainingNode === null ? null : (
          <g
            onMouseEnter={() => setHovered(remainingNode.id)}
            onMouseLeave={() => setHovered(null)}
            className={cn(
              "transition-opacity duration-150",
              hovered !== null && hovered !== remainingNode.id && hovered !== "masuk"
                ? "opacity-35"
                : "opacity-100",
            )}
          >
            <title>
              Sisa
              {"\n"}Masuk {fullRupiah(remainingNode.amount)}
            </title>
            <rect
              x={SANKEY_OUTCOME_X}
              y={remainingNode.y}
              width={SANKEY_NODE_WIDTH}
              height={Math.max(remainingNode.height, 2)}
              rx={4}
              fill={colorForSideNode(remainingNode)}
            />
            <text
              x={SANKEY_OUTCOME_X + SANKEY_NODE_WIDTH + 12}
              y={remainingNode.centerY - 2}
              paintOrder="stroke"
              strokeWidth={4}
              className="fill-foreground stroke-background text-sm font-semibold"
            >
              Sisa
            </text>
            <text
              x={SANKEY_OUTCOME_X + SANKEY_NODE_WIDTH + 12}
              y={remainingNode.centerY + 14}
              paintOrder="stroke"
              strokeWidth={4}
              className="fill-muted-foreground stroke-background text-xs tabular-nums"
            >
              {fullRupiah(remainingNode.amount)} ·{" "}
              {(
                (remainingNode.amount / Math.max(layout.incomingTotal, 1)) * 100
              ).toFixed(remainingNode.amount / Math.max(layout.incomingTotal, 1) >= 0.1 ? 0 : 1)}
              %
            </text>
          </g>
        )}

        <MidNode
          node={masuk}
          x={SANKEY_INCOME_X}
          active={expanded?.kind === "mode" && expanded.mode === "incoming"}
          hovered={hovered === "masuk"}
          onHover={setHovered}
          onToggle={(mode, focus) => onToggle({ kind: "mode", mode }, focus)}
        />
        <MidNode
          node={keluar}
          x={SANKEY_OUTCOME_X}
          active={expanded?.kind === "mode" && expanded.mode === "outcoming"}
          hovered={hovered === "keluar"}
          onHover={setHovered}
          onToggle={(mode, focus) => onToggle({ kind: "mode", mode }, focus)}
        />
      </svg>
    </motion.div>
  );
}

function MidNode({
  node,
  x,
  active,
  hovered,
  onHover,
  onToggle,
}: {
  node: SankeyMidNode;
  x: number;
  active: boolean;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onToggle: (mode: RecordMode, focus: SankeyFocus) => void;
}) {
  const color = MODE_COLOR[node.mode];
  const label = MODE_LABEL[node.mode];
  const fullId = node.mode === "incoming" ? "masuk" : "keluar";
  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={active}
      aria-label={`${label} ${fullRupiah(node.total)}, ${
        active ? "tutup distribusi" : "lihat distribusi"
      }`}
      onClick={() =>
        onToggle(node.mode, {
          x: x + SANKEY_NODE_WIDTH / 2,
          y: node.centerY,
          rect: {
            x,
            y: node.y,
            width: SANKEY_NODE_WIDTH,
            height: Math.max(node.height, 2),
          },
          label,
          amount: node.total,
          color,
        })
      }
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onToggle(node.mode, {
          x: x + SANKEY_NODE_WIDTH / 2,
          y: node.centerY,
          rect: {
            x,
            y: node.y,
            width: SANKEY_NODE_WIDTH,
            height: Math.max(node.height, 2),
          },
          label,
          amount: node.total,
          color,
        });
      }}
      onMouseEnter={() => onHover(fullId)}
      onMouseLeave={() => onHover(null)}
      className="cursor-pointer outline-none"
    >
      {active ? (
        <rect
          x={x - 4}
          y={node.y - 4}
          width={SANKEY_NODE_WIDTH + 8}
          height={Math.max(node.height + 8, 12)}
          rx={5}
          fill="none"
          stroke={color}
          strokeWidth={2}
          className="opacity-50"
        />
      ) : null}
      <rect
        x={x}
        y={node.y}
        width={SANKEY_NODE_WIDTH}
        height={Math.max(node.height, 2)}
        rx={4}
        fill={color}
        className={cn("transition-opacity", hovered ? "opacity-80" : "opacity-100")}
      />
      <text
        x={x + SANKEY_NODE_WIDTH / 2}
        y={node.y - 30}
        textAnchor="middle"
        className="fill-foreground text-sm font-bold"
      >
        {label}
      </text>
      <text
        x={x + SANKEY_NODE_WIDTH / 2}
        y={node.y - 14}
        textAnchor="middle"
        className="fill-muted-foreground text-xs tabular-nums"
      >
        {fullRupiah(node.total)}
      </text>
    </g>
  );
}
