import { describe, expect, test } from "bun:test";
import {
  DRILL_MIN_FLOW,
  DRILL_SLOT,
  layoutDrill,
  type DrillInputNode,
} from "./drill-layout";

function branch(
  id: string,
  amount: number,
  children: DrillInputNode[] = [],
): DrillInputNode {
  return {
    id,
    label: id,
    sublabel: "",
    amount,
    at: 1,
    grain: "day",
    children,
  };
}

describe("drill Sankey layout", () => {
  test("child ribbons add up to their parent and never drop below the floor", () => {
    const hours = Array.from({ length: 24 }, (_, index) =>
      branch(`h${index}`, index === 0 ? 990 : 1),
    );
    const layout = layoutDrill([branch("day1", 1014, hours)]);
    const parent = layout.nodes.find((node) => node.id === "day1");
    const children = layout.nodes.filter((node) => node.id.startsWith("h"));
    expect(parent).toBeDefined();
    expect(children).toHaveLength(24);
    expect(children.reduce((sum, node) => sum + node.height, 0)).toBeCloseTo(
      parent!.height,
      4,
    );
    for (const child of children) {
      expect(child.height).toBeGreaterThanOrEqual(DRILL_MIN_FLOW - 0.001);
    }
    // The expanded parent is tall enough for all its children, even when one
    // child is tiny.
    expect(parent!.height).toBeGreaterThanOrEqual(24 * DRILL_MIN_FLOW);
  });

  test("labels in each column have their own slot", () => {
    const layout = layoutDrill([
      branch("a", 100),
      branch("b", 1),
      branch("c", 1),
      branch("d", 1),
    ]);
    const nodes = layout.nodes.sort((left, right) => left.centerY - right.centerY);
    for (let index = 1; index < nodes.length; index += 1) {
      expect(nodes[index]!.centerY - nodes[index - 1]!.centerY).toBeGreaterThanOrEqual(
        DRILL_SLOT,
      );
    }
  });
});
