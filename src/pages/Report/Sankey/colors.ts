/**
 * The report's chart palette.
 *
 * Category colours are derived from the category's id, so the same category keeps
 * the same colour when the period changes or another category is added. The two
 * directions have fixed, strongly contrastive colours — green for money in and
 * warm orange/red for money out — used by the source nodes, their flows, and the
 * matching distribution bars.
 */
const CATEGORY_PALETTE = [
  "#0ea5e9", // sky
  "#10b981", // emerald
  "#f59e0b", // amber
  "#8b5cf6", // violet
  "#ec4899", // pink
  "#14b8a6", // teal
  "#f97316", // orange
  "#6366f1", // indigo
  "#84cc16", // lime
  "#06b6d4", // cyan
  "#a855f7", // purple
  "#ef4444", // red
];

export const MODE_COLOR = {
  incoming: "#10b981",
  outcoming: "#f97316",
} as const;

/** The pooled Masuk -> Keluar band, bridging the two direction colours. */
export const TRANSFER_FROM = MODE_COLOR.incoming;
export const TRANSFER_TO = MODE_COLOR.outcoming;

export function colorForSideNode(node: {
  colorId: string;
  synthetic: "external" | "remaining" | null;
}): string {
  if (node.synthetic === "external") return "#0ea5e9";
  if (node.synthetic === "remaining") return "#14b8a6";
  return colorForCategory(node.colorId);
}

export function colorForCategory(id: string): string {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return CATEGORY_PALETTE[hash % CATEGORY_PALETTE.length] ?? CATEGORY_PALETTE[0]!;
}

/** Short rupiah for a label beside a node: `Rp23,4 jt`. */
export function shortRupiah(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1_000_000_000) return `${sign}Rp${trim(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${sign}Rp${trim(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}Rp${trim(abs / 1_000)} rb`;
  return `${sign}Rp${abs.toLocaleString("id-ID")}`;
}

export function fullRupiah(value: number): string {
  return `${value < 0 ? "−" : ""}Rp${Math.abs(value).toLocaleString("id-ID")}`;
}

function trim(value: number): string {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 1 });
}

/** Truncate a label that would otherwise run into the chart edge. */
export function truncateLabel(text: string, max = 24): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
