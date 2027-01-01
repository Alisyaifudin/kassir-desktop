import type { ReportTotals } from "~/services/report";

/**
 * Geometry for the report's Sankey:
 *
 * ```text
 * income categories ─┐
 *                    ├─> Masuk ─┬─> Keluar ─> expense categories
 * Eksternal (if out>in) ────────┘  │
 *                        Sisa (if in>out)
 * ```
 *
 * `Masuk` carries the real income total and `Keluar` the real expense total, so
 * the two aggregates are never forced to the same height. When expenses exceed
 * income, `Eksternal` joins the flow between them; when income exceeds expenses,
 * the leftover leaves `Masuk` as `Sisa`, visually separated from `Keluar` by a
 * gap. Every flow bands at least `MIN_FLOW_HEIGHT` tall, so a one-rupiah
 * category still has a visible ribbon instead of a sub-pixel hairline.
 */
export const SANKEY_WIDTH = 1000;
export const SANKEY_PAD_TOP = 64;
export const SANKEY_PAD_BOTTOM = 24;
export const SANKEY_NODE_WIDTH = 16;
export const SANKEY_LEFT_LABEL_X = 186;
export const SANKEY_LEFT_NODE_X = 200;
export const SANKEY_INCOME_X = 416;
export const SANKEY_OUTCOME_X = 594;
export const SANKEY_RIGHT_NODE_X = 800;
export const SANKEY_RIGHT_LABEL_X = 828;
export const SANKEY_LABEL_SLOT = 44;
export const SANKEY_MIN_FLOW_HEIGHT = 6;
const NODE_GAP = 10;
const BRANCH_GAP = 22;

export type SankeyCategoryInput = {
  id: string;
  name: string;
  order: number;
  incoming: number;
  outcoming: number;
};

export type SankeyMode = "incoming" | "outcoming";
export type SankeySynthetic = "external" | "remaining";

export type SankeySideNode = {
  id: string;
  name: string;
  /** The category id (or synthetic marker) the colour is derived from. */
  colorId: string;
  amount: number;
  order: number;
  synthetic: SankeySynthetic | null;
  /** Vertical centre, where the label sits. */
  centerY: number;
  /** The drawn bar (proportional to value, floored for visibility). */
  y: number;
  height: number;
  /** The reserved slot; at least `SANKEY_LABEL_SLOT` tall. */
  slot: number;
};

export type SankeyMidNode = {
  mode: SankeyMode;
  total: number;
  centerY: number;
  y: number;
  height: number;
};

type LinkBase = {
  amount: number;
  sourceY0: number;
  sourceY1: number;
  targetY0: number;
  targetY1: number;
};

export type SankeyLink =
  | (LinkBase & { kind: "source"; fromId: string; toId: "masuk" })
  | (LinkBase & { kind: "transfer"; fromId: "masuk"; toId: "keluar" })
  | (LinkBase & { kind: "external"; fromId: string; toId: "keluar" })
  | (LinkBase & { kind: "remaining"; fromId: "masuk"; toId: string })
  | (LinkBase & { kind: "target"; fromId: "keluar"; toId: string });

export type SankeyLayout = {
  width: number;
  height: number;
  /** The vertical scale anchor: `max(in, out)`. */
  total: number;
  incomingTotal: number;
  outcomingTotal: number;
  external: number;
  remaining: number;
  leftNodes: SankeySideNode[];
  rightNodes: SankeySideNode[];
  /** `Sisa`, placed under `Keluar` as Masuk's second branch. */
  remainingNode: SankeySideNode | null;
  /** `null` when there is nothing to draw. */
  midNodes: { masuk: SankeyMidNode; keluar: SankeyMidNode } | null;
  links: SankeyLink[];
};

type RawSideNode = {
  id: string;
  name: string;
  colorId: string;
  amount: number;
  order: number;
  synthetic: SankeySynthetic | null;
};

/**
 * Split `totalHeight` across `amounts` proportionally, but never below
 * `minBand`. When the proportional shares are all already at least `minBand`,
 * the leftover is shared out proportionally so the total stays exact.
 */
function allocateBands(
  amounts: readonly number[],
  totalHeight: number,
  minBand: number,
): number[] {
  if (amounts.length === 0) return [];
  if (totalHeight <= 0) return amounts.map(() => 0);
  const effectiveMin = Math.min(minBand, totalHeight / amounts.length);
  const totalAmount = amounts.reduce((sum, amount) => sum + amount, 0);
  const weights =
    totalAmount > 0
      ? amounts
      : amounts.map(() => 1);
  const result = amounts.map(() => 0);
  const active = new Set(amounts.map((_, index) => index));
  let remainingHeight = totalHeight;

  // Water-fill: clamp the tiny flows to the minimum, then split what is left
  // among the larger flows by their real amounts. Exact sum, every tiny ribbon
  // still visible.
  while (active.size > 0) {
    const activeWeight = [...active].reduce(
      (sum, index) => sum + (weights[index] ?? 0),
      0,
    );
    const under: number[] = [];
    for (const index of active) {
      const share =
        activeWeight > 0
          ? (remainingHeight * (weights[index] ?? 0)) / activeWeight
          : remainingHeight / active.size;
      if (share < effectiveMin) under.push(index);
    }
    if (under.length === 0) {
      for (const index of active) {
        const share =
          activeWeight > 0
            ? (remainingHeight * (weights[index] ?? 0)) / activeWeight
            : remainingHeight / active.size;
        result[index] = share;
      }
      break;
    }
    for (const index of under) {
      result[index] = effectiveMin;
      remainingHeight -= effectiveMin;
      active.delete(index);
    }
    if (active.size === 0) break;
  }

  const sum = result.reduce((total, height) => total + height, 0);
  if (result.length > 0) {
    result[result.length - 1] = (result[result.length - 1] ?? 0) + (totalHeight - sum);
  }
  return result;
}

function layoutSide(
  items: RawSideNode[],
  heights: readonly number[],
  offsetTop: number,
): { nodes: SankeySideNode[]; height: number } {
  let cursor = 0;
  const nodes = items.map((item, index) => {
    const height = Math.max(heights[index] ?? 0, 2);
    const slot = Math.max(height, SANKEY_LABEL_SLOT);
    const centerY = offsetTop + cursor + slot / 2;
    cursor += slot + NODE_GAP;
    return {
      ...item,
      centerY,
      y: centerY - height / 2,
      height,
      slot,
    };
  });
  return { nodes, height: Math.max(0, cursor - NODE_GAP) };
}

export function layoutSankey(categories: readonly SankeyCategoryInput[]): SankeyLayout {
  const incomeRaw: RawSideNode[] = [];
  const expenseRaw: RawSideNode[] = [];

  for (const category of categories) {
    if (category.incoming > 0) {
      incomeRaw.push({
        id: `in:${category.id}`,
        name: category.name,
        colorId: category.id,
        amount: category.incoming,
        order: category.order,
        synthetic: null,
      });
    }
    if (category.outcoming > 0) {
      expenseRaw.push({
        id: `out:${category.id}`,
        name: category.name,
        colorId: category.id,
        amount: category.outcoming,
        order: category.order,
        synthetic: null,
      });
    }
  }

  incomeRaw.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  expenseRaw.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  const incomingTotal = incomeRaw.reduce((sum, node) => sum + node.amount, 0);
  const outcomingTotal = expenseRaw.reduce((sum, node) => sum + node.amount, 0);
  const external = Math.max(0, outcomingTotal - incomingTotal);
  const remaining = Math.max(0, incomingTotal - outcomingTotal);
  const total = Math.max(incomingTotal, outcomingTotal);

  if (total <= 0) {
    return {
      width: SANKEY_WIDTH,
      height: 320,
      total: 0,
      incomingTotal,
      outcomingTotal,
      external,
      remaining,
      leftNodes: [],
      rightNodes: [],
      remainingNode: null,
      midNodes: null,
      links: [],
    };
  }

  const maxSideCount = Math.max(incomeRaw.length, expenseRaw.length, 1);
  const baseFlowHeight = Math.max(260, maxSideCount * (SANKEY_LABEL_SLOT + NODE_GAP));
  const pxPerValue = baseFlowHeight / total;

  const spent = Math.min(incomingTotal, outcomingTotal);
  const spentBand =
    spent > 0 ? Math.max(spent * pxPerValue, SANKEY_MIN_FLOW_HEIGHT) : 0;
  const remainingBand =
    remaining > 0 ? Math.max(remaining * pxPerValue, SANKEY_MIN_FLOW_HEIGHT) : 0;
  const externalBand =
    external > 0 ? Math.max(external * pxPerValue, SANKEY_MIN_FLOW_HEIGHT) : 0;

  const masukHeight = spentBand + remainingBand;
  const keluarHeight = spentBand + externalBand;

  // Left column: incoming categories, then Eksternal (when needed).
  const leftRaw: RawSideNode[] = [...incomeRaw];
  const leftHeights = allocateBands(
    incomeRaw.map((node) => node.amount),
    masukHeight,
    SANKEY_MIN_FLOW_HEIGHT,
  );
  if (external > 0) {
    leftRaw.push({
      id: "__external__",
      name: "Eksternal",
      colorId: "__external__",
      amount: external,
      order: Number.MAX_SAFE_INTEGER,
      synthetic: "external",
    });
    leftHeights.push(externalBand);
  }
  const leftMeasured = layoutSide(
    leftRaw,
    leftHeights.map((height, index) =>
      leftRaw[index]?.synthetic === "external" ? externalBand : height,
    ),
    SANKEY_PAD_TOP,
  );

  // Right column: expense categories only; Sisa is a mid-column branch.
  const rightHeights = allocateBands(
    expenseRaw.map((node) => node.amount),
    keluarHeight,
    SANKEY_MIN_FLOW_HEIGHT,
  );
  const rightMeasured = layoutSide(expenseRaw, rightHeights, SANKEY_PAD_TOP);

  let remainingNode: SankeySideNode | null = null;
  if (remaining > 0) {
    const branchGap = keluarHeight > 0 ? BRANCH_GAP : 0;
    const y = SANKEY_PAD_TOP + keluarHeight + branchGap;
    const height = Math.max(remainingBand, 2);
    const centerY = y + height / 2;
    remainingNode = {
      id: "__remaining__",
      name: "Sisa",
      colorId: "__remaining__",
      amount: remaining,
      order: Number.MAX_SAFE_INTEGER,
      synthetic: "remaining",
      centerY,
      y,
      height,
      slot: Math.max(height, SANKEY_LABEL_SLOT),
    };
  }

  const midBottom =
    remainingNode !== null
      ? keluarHeight +
        (keluarHeight > 0 ? BRANCH_GAP : 0) +
        remainingNode.height
      : keluarHeight;
  const contentHeight = Math.max(
    masukHeight,
    midBottom,
    leftMeasured.height,
    rightMeasured.height,
  );

  const masuk: SankeyMidNode = {
    mode: "incoming",
    total: incomingTotal,
    centerY: SANKEY_PAD_TOP + masukHeight / 2,
    y: SANKEY_PAD_TOP,
    height: masukHeight,
  };
  const keluar: SankeyMidNode = {
    mode: "outcoming",
    total: outcomingTotal,
    centerY: SANKEY_PAD_TOP + keluarHeight / 2,
    y: SANKEY_PAD_TOP,
    height: keluarHeight,
  };
  const height = SANKEY_PAD_TOP + contentHeight + SANKEY_PAD_BOTTOM;

  const leftNodes = leftMeasured.nodes;
  const rightNodes = rightMeasured.nodes;
  const links: SankeyLink[] = [];

  // Income categories -> Masuk, using the allocated bands in visual order.
  let masukY = masuk.y;
  for (const node of leftNodes) {
    if (node.synthetic !== null) continue;
    links.push({
      kind: "source",
      fromId: node.id,
      toId: "masuk",
      amount: node.amount,
      sourceY0: node.y,
      sourceY1: node.y + node.height,
      targetY0: masukY,
      targetY1: masukY + node.height,
    });
    masukY += node.height;
  }

  // Masuk -> Keluar: only the spent part of income.
  if (spentBand > 0) {
    links.push({
      kind: "transfer",
      fromId: "masuk",
      toId: "keluar",
      amount: spent,
      sourceY0: masuk.y,
      sourceY1: masuk.y + spentBand,
      targetY0: keluar.y,
      targetY1: keluar.y + spentBand,
    });
  }

  // Eksternal -> Keluar, below the part funded by income.
  const externalNode = leftNodes.find((node) => node.synthetic === "external");
  if (externalNode !== undefined && externalBand > 0) {
    links.push({
      kind: "external",
      fromId: externalNode.id,
      toId: "keluar",
      amount: external,
      sourceY0: externalNode.y,
      sourceY1: externalNode.y + externalNode.height,
      targetY0: keluar.y + spentBand,
      targetY1: keluar.y + spentBand + externalBand,
    });
  }

  // Keluar -> expense categories, using the allocated bands in visual order.
  let keluarY = keluar.y;
  for (const node of rightNodes) {
    links.push({
      kind: "target",
      fromId: "keluar",
      toId: node.id,
      amount: node.amount,
      sourceY0: keluarY,
      sourceY1: keluarY + node.height,
      targetY0: node.y,
      targetY1: node.y + node.height,
    });
    keluarY += node.height;
  }

  // Masuk -> Sisa: the second branch out of income, separated from Keluar.
  if (remainingNode !== null && remainingBand > 0) {
    links.push({
      kind: "remaining",
      fromId: "masuk",
      toId: remainingNode.id,
      amount: remaining,
      sourceY0: masuk.y + spentBand,
      sourceY1: masuk.y + spentBand + remainingBand,
      targetY0: remainingNode.y,
      targetY1: remainingNode.y + remainingNode.height,
    });
  }

  return {
    width: SANKEY_WIDTH,
    height,
    total,
    incomingTotal,
    outcomingTotal,
    external,
    remaining,
    leftNodes,
    rightNodes,
    remainingNode,
    midNodes: { masuk, keluar },
    links,
  };
}


/** The category rows the main Sankey draws, including positive rounding. */
export function sankeyCategoriesFromTotals(
  totals: ReportTotals,
): SankeyCategoryInput[] {
  const merged = new Map<string, SankeyCategoryInput>();
  for (const row of totals.categories) {
    if (row.total <= 0) continue;
    const existing =
      merged.get(row.categoryId) ??
      ({
        id: row.categoryId,
        name: row.categoryName,
        order: row.order,
        incoming: 0,
        outcoming: 0,
      } satisfies SankeyCategoryInput);
    existing[row.mode] += row.total;
    merged.set(row.categoryId, existing);
  }
  if (totals.incomingRounding > 0) {
    merged.set("__rounding__:incoming", {
      id: "__rounding__:incoming",
      name: "Pembulatan",
      order: 100_000,
      incoming: totals.incomingRounding,
      outcoming: 0,
    });
  }
  if (totals.outcomingRounding > 0) {
    merged.set("__rounding__:outcoming", {
      id: "__rounding__:outcoming",
      name: "Pembulatan",
      order: 100_000,
      incoming: 0,
      outcoming: totals.outcomingRounding,
    });
  }
  return [...merged.values()];
}
