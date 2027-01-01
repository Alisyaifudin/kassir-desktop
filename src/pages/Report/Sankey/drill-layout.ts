import type { FlowGrain, FlowLine } from "~/services/report";

/**
 * Layout for the drilled-into Sankey: one subject node on the left, its time
 * branches on the right, and — for the one branch the operator opened — another
 * column of children, down to the individual lines.
 *
 * Pure arithmetic, like the main graph: labels sit in fixed slots, and each
 * expanded node is guaranteed enough height for its children's ribbons.
 */
export const DRILL_NODE_W = 16;
export const DRILL_PAD_TOP = 56;
export const DRILL_PAD_BOTTOM = 24;
export const DRILL_SLOT = 42;
export const DRILL_GAP = 8;
export const DRILL_MIN_FLOW = 6;
export const DRILL_LABEL_W = 180;
export const DRILL_FLOW_GAP = 64;
export const DRILL_ROOT_LABEL_W = 190;
const COL_STEP = DRILL_NODE_W + DRILL_LABEL_W + DRILL_FLOW_GAP;

export function drillColumnX(depth: number): number {
  const rootX = DRILL_ROOT_LABEL_W + 12;
  return depth === 0 ? rootX : rootX + depth * COL_STEP;
}

export type DrillInputNode = {
  id: string;
  label: string;
  sublabel: string;
  amount: number;
  at?: number;
  grain?: FlowGrain;
  line?: FlowLine;
  children: DrillInputNode[];
};

export type DrillLayoutNode = DrillInputNode & {
  depth: number;
  x: number;
  y: number;
  height: number;
  centerY: number;
};

export type DrillLink = {
  fromId: string;
  toId: string;
  amount: number;
  sourceX: number;
  targetX: number;
  sourceY0: number;
  sourceY1: number;
  targetY0: number;
  targetY1: number;
};

export type DrillLayout = {
  width: number;
  height: number;
  root: {
    x: number;
    y: number;
    width: number;
    height: number;
    centerY: number;
  };
  nodes: DrillLayoutNode[];
  links: DrillLink[];
};

function requiredHeight(node: DrillInputNode): number {
  if (node.children.length === 0) return DRILL_MIN_FLOW;
  return Math.max(
    DRILL_MIN_FLOW,
    node.children.reduce((sum, child) => sum + requiredHeight(child), 0),
  );
}

function allocateWithMinimums(
  amounts: readonly number[],
  totalHeight: number,
  minimums: readonly number[],
): number[] {
  if (amounts.length === 0) return [];
  if (totalHeight <= 0) return amounts.map(() => 0);
  const minSum = minimums.reduce((sum, value) => sum + value, 0);
  const effectiveMin =
    minSum > totalHeight
      ? minimums.map((value) => (value * totalHeight) / minSum)
      : [...minimums];
  const totalWeight = amounts.reduce((sum, amount) => sum + amount, 0);
  const weights = totalWeight > 0 ? amounts : amounts.map(() => 1);
  const result = amounts.map(() => 0);
  const active = new Set(amounts.map((_, index) => index));
  let remaining = totalHeight;

  while (active.size > 0) {
    const activeWeight = [...active].reduce(
      (sum, index) => sum + (weights[index] ?? 0),
      0,
    );
    const under: number[] = [];
    for (const index of active) {
      const share =
        activeWeight > 0
          ? (remaining * (weights[index] ?? 0)) / activeWeight
          : remaining / active.size;
      if (share < (effectiveMin[index] ?? 0) - 1e-9) under.push(index);
    }
    if (under.length === 0) {
      for (const index of active) {
        result[index] =
          activeWeight > 0
            ? (remaining * (weights[index] ?? 0)) / activeWeight
            : remaining / active.size;
      }
      break;
    }
    for (const index of under) {
      result[index] = effectiveMin[index] ?? 0;
      remaining -= result[index] ?? 0;
      active.delete(index);
    }
  }

  const sum = result.reduce((total, value) => total + value, 0);
  if (result.length > 0) {
    result[result.length - 1] = (result[result.length - 1] ?? 0) + (totalHeight - sum);
  }
  return result;
}

function collectDepths(tree: readonly DrillInputNode[]): Map<number, DrillInputNode[]> {
  const columns = new Map<number, DrillInputNode[]>();
  const visit = (node: DrillInputNode, depth: number) => {
    const list = columns.get(depth) ?? [];
    list.push(node);
    columns.set(depth, list);
    for (const child of node.children) visit(child, depth + 1);
  };
  for (const node of tree) visit(node, 1);
  return columns;
}

export function layoutDrill(tree: readonly DrillInputNode[]): DrillLayout {
  const rootX = drillColumnX(0);
  if (tree.length === 0) {
    return {
      width: 1000,
      height: 240,
      root: { x: rootX, y: DRILL_PAD_TOP, width: DRILL_NODE_W, height: 0, centerY: DRILL_PAD_TOP },
      nodes: [],
      links: [],
    };
  }

  const columns = collectDepths(tree);
  const depths = [...columns.keys()];
  const maxDepth = Math.max(...depths);
  const maxCount = Math.max(...[...columns.values()].map((list) => list.length), 1);
  const requiredTop = tree.reduce((sum, node) => sum + requiredHeight(node), 0);
  const rootHeight = Math.max(
    320,
    Math.min(maxCount * (DRILL_SLOT + DRILL_GAP), 900),
    requiredTop,
  );

  const heights = new Map<string, number>();
  const assignHeights = (node: DrillInputNode, height: number) => {
    heights.set(node.id, height);
    if (node.children.length === 0) return;
    const childHeights = allocateWithMinimums(
      node.children.map((child) => child.amount),
      height,
      node.children.map((child) => requiredHeight(child)),
    );
    node.children.forEach((child, index) => assignHeights(child, childHeights[index] ?? 0));
  };
  const topHeights = allocateWithMinimums(
    tree.map((node) => node.amount),
    rootHeight,
    tree.map((node) => requiredHeight(node)),
  );
  tree.forEach((node, index) => assignHeights(node, topHeights[index] ?? 0));

  const nodes: DrillLayoutNode[] = [];
  const columnHeights = new Map<number, number>();
  for (const depth of depths) {
    const list = columns.get(depth) ?? [];
    let cursor = 0;
    for (const node of list) {
      const height = Math.max(heights.get(node.id) ?? 0, 2);
      const slot = Math.max(height, DRILL_SLOT);
      const centerY = DRILL_PAD_TOP + cursor + slot / 2;
      cursor += slot + DRILL_GAP;
      nodes.push({
        ...node,
        depth,
        x: drillColumnX(depth),
        y: centerY - height / 2,
        height,
        centerY,
      });
    }
    columnHeights.set(depth, Math.max(0, cursor - DRILL_GAP));
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node] as const));
  const links: DrillLink[] = [];

  const pushLinks = (
    parentId: string,
    parentX: number,
    parentY: number,
    children: readonly DrillInputNode[],
  ) => {
    let sy = parentY;
    for (const child of children) {
      const target = nodeById.get(child.id);
      if (target === undefined) continue;
      links.push({
        fromId: parentId,
        toId: child.id,
        amount: child.amount,
        sourceX: parentX + DRILL_NODE_W,
        targetX: target.x,
        sourceY0: sy,
        sourceY1: sy + target.height,
        targetY0: target.y,
        targetY1: target.y + target.height,
      });
      sy += target.height;
    }
  };

  pushLinks("__root__", rootX, DRILL_PAD_TOP, tree);
  for (const node of nodes) {
    if (node.children.length === 0) continue;
    pushLinks(node.id, node.x, node.y, node.children);
  }

  const contentHeight = Math.max(
    rootHeight,
    ...[...columnHeights.values()],
  );
  const height = DRILL_PAD_TOP + contentHeight + DRILL_PAD_BOTTOM;
  const width = Math.max(
    1000,
    drillColumnX(maxDepth) + DRILL_NODE_W + DRILL_LABEL_W + 24,
  );

  return {
    width,
    height,
    root: {
      x: rootX,
      y: DRILL_PAD_TOP,
      width: DRILL_NODE_W,
      height: rootHeight,
      centerY: DRILL_PAD_TOP + rootHeight / 2,
    },
    nodes,
    links,
  };
}
