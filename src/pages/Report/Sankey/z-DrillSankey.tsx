import { useMemo, useState } from "react";
import { capitalize } from "~/lib/utils";
import { formatTime } from "~/lib/date";
import type { FlowLine } from "~/services/report";
import { fullRupiah, truncateLabel } from "./colors";
import {
  DRILL_NODE_W,
  layoutDrill,
  type DrillInputNode,
} from "./drill-layout";

function ribbonPath(
  x1: number,
  y1a: number,
  y1b: number,
  x2: number,
  y2a: number,
  y2b: number,
): string {
  const bend = (x2 - x1) * 0.42;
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

/**
 * The drilled Sankey: `[subject] --> [branches]`, and the one branch opened
 * further becomes a parent of its own children in the next column.
 */
export function DrillSankey({
  root,
  tree,
  color,
  loading,
  error,
  onExpand,
  onOpenLine,
  onUp,
}: {
  root: { label: string; sublabel: string; amount: number };
  tree: DrillInputNode[];
  color: string;
  loading: boolean;
  error: string | null;
  onExpand: (node: DrillInputNode) => void;
  onOpenLine: (line: FlowLine) => void;
  onUp: () => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const layout = useMemo(() => layoutDrill(tree), [tree]);

  return (
    <div className="flex flex-col gap-1">
      {error === null ? null : (
        <p className="px-1 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      {tree.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {loading ? "Memuat rincian…" : `Belum ada rincian untuk ${root.label}.`}
        </p>
      ) : (
        <svg
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="block select-none"
          role="img"
          aria-label={`Rincian ${root.label}`}
        >
            {layout.links.map((link) => {
              const dimmed =
                hovered !== null && hovered !== link.fromId && hovered !== link.toId;
              return (
                <path
                  key={`${link.fromId}:${link.toId}`}
                  d={ribbonPath(
                    link.sourceX,
                    link.sourceY0,
                    link.sourceY1,
                    link.targetX,
                    link.targetY0,
                    link.targetY1,
                  )}
                  fill={color}
                  className={
                    dimmed
                      ? "opacity-10 transition-opacity duration-150"
                      : "opacity-35 transition-opacity duration-150"
                  }
                />
              );
            })}

            <g
              role="button"
              tabIndex={0}
              aria-label={`${root.label} ${fullRupiah(root.amount)}, naik satu tingkat`}
              onClick={onUp}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                onUp();
              }}
              onMouseEnter={() => setHovered("__root__")}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer outline-none"
            >
              <title>
                {root.label}
                {"\n"}
                {fullRupiah(root.amount)}
                {root.sublabel === "" ? "" : ` · ${root.sublabel}`}
                {"\n"}Klik untuk naik satu tingkat
              </title>
              <rect
                x={layout.root.x}
                y={layout.root.y}
                width={DRILL_NODE_W}
                height={Math.max(layout.root.height, 2)}
                rx={4}
                fill={color}
                className={
                  hovered === "__root__"
                    ? "opacity-80 transition-opacity duration-150"
                    : "opacity-100 transition-opacity duration-150"
                }
              />
              <text
                x={layout.root.x - 12}
                y={layout.root.centerY - 2}
                textAnchor="end"
                className="fill-foreground text-sm font-bold"
              >
                {truncateLabel(root.label, 22)}
              </text>
              <text
                x={layout.root.x - 12}
                y={layout.root.centerY + 14}
                textAnchor="end"
                className="fill-muted-foreground text-xs tabular-nums"
              >
                {fullRupiah(root.amount)}
              </text>
            </g>

            {layout.nodes.map((node) => {
              const hasChildren = node.children.length > 0;
              const isLine = node.line !== undefined;
              const dimmed =
                hovered !== null && hovered !== node.id && hovered !== "__root__";
              const showRightLabel = !hasChildren;
              return (
                <g
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  aria-expanded={hasChildren ? true : undefined}
                  aria-label={
                    isLine
                      ? `${node.label} ${fullRupiah(node.amount)}, buka klasifikasi`
                      : `${node.label} ${fullRupiah(node.amount)}, ${
                          hasChildren ? "tutup rincian" : "lihat rincian"
                        }`
                  }
                  onClick={() => {
                    if (node.line !== undefined) onOpenLine(node.line);
                    else onExpand(node);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (node.line !== undefined) onOpenLine(node.line);
                    else onExpand(node);
                  }}
                  onMouseEnter={() => setHovered(node.id)}
                  onMouseLeave={() => setHovered(null)}
                  className="cursor-pointer outline-none"
                >
                  <title>
                    {node.label}
                    {"\n"}
                    {fullRupiah(node.amount)}
                    {isLine && node.line !== undefined
                      ? `\n${formatTime(node.line.at)} · Kasir ${capitalize(node.line.cashier)}`
                      : node.sublabel === ""
                        ? ""
                        : `\n${node.sublabel}`}
                  </title>
                  {hasChildren ? (
                    <rect
                      x={node.x - 4}
                      y={node.y - 4}
                      width={DRILL_NODE_W + 8}
                      height={Math.max(node.height + 8, 12)}
                      rx={5}
                      fill="none"
                      stroke={color}
                      strokeWidth={2}
                      className="opacity-40"
                    />
                  ) : null}
                  <rect
                    x={node.x}
                    y={node.y}
                    width={DRILL_NODE_W}
                    height={Math.max(node.height, 2)}
                    rx={4}
                    fill={color}
                    className={
                      dimmed
                        ? "opacity-35 transition-opacity duration-150"
                        : "opacity-100 transition-opacity duration-150"
                    }
                  />
                  {showRightLabel ? (
                    <>
                      <text
                        x={node.x + DRILL_NODE_W + 10}
                        y={node.centerY - 2}
                        className="fill-foreground text-sm font-semibold"
                      >
                        {truncateLabel(node.label, 24)}
                      </text>
                      <text
                        x={node.x + DRILL_NODE_W + 10}
                        y={node.centerY + 14}
                        className="fill-muted-foreground text-xs tabular-nums"
                      >
                        {truncateLabel(
                          `${fullRupiah(node.amount)}${
                            node.sublabel === "" ? "" : ` · ${node.sublabel}`
                          }`,
                          30,
                        )}
                      </text>
                    </>
                  ) : (
                    <>
                      <text
                        x={node.x + DRILL_NODE_W / 2}
                        y={node.y - 28}
                        textAnchor="middle"
                        className="fill-foreground text-sm font-semibold"
                      >
                        {truncateLabel(node.label, 22)}
                      </text>
                      <text
                        x={node.x + DRILL_NODE_W / 2}
                        y={node.y - 12}
                        textAnchor="middle"
                        className="fill-muted-foreground text-xs tabular-nums"
                      >
                        {fullRupiah(node.amount)}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
        </svg>
      )}
    </div>
  );
}
