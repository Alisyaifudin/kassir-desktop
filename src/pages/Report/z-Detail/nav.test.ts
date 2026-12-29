import { describe, expect, test } from "bun:test";
import type { DayRecord } from "~/services/report";
import { incompleteNeighbor, needsClassification } from "./nav";

function record(overrides: Partial<DayRecord> = {}): DayRecord {
  return {
    id: "a",
    mode: "incoming",
    cashier: "budi",
    date: 1_000,
    fix: 0,
    grandTotal: 10_000,
    isCredit: false,
    lines: 1,
    unclassified: 0,
    stale: 0,
    ...overrides,
  };
}

const DAY = [
  record({ id: "done-1" }),
  record({ id: "todo-1", unclassified: 1 }),
  record({ id: "done-2" }),
  record({ id: "moved", stale: 2 }),
  record({ id: "done-3" }),
];

describe("incomplete record navigation", () => {
  test("a record is incomplete when a line is unclassified or stale", () => {
    expect(needsClassification(record())).toBe(false);
    expect(needsClassification(record({ unclassified: 1 }))).toBe(true);
    expect(needsClassification(record({ stale: 1 }))).toBe(true);
  });

  test("next skips finished records and finds the next incomplete one", () => {
    expect(incompleteNeighbor(DAY, "done-1", 1)?.id).toBe("todo-1");
    expect(incompleteNeighbor(DAY, "todo-1", 1)?.id).toBe("moved");
    expect(incompleteNeighbor(DAY, "done-2", 1)?.id).toBe("moved");
  });

  test("previous skips finished records and finds the earlier incomplete one", () => {
    expect(incompleteNeighbor(DAY, "done-3", -1)?.id).toBe("moved");
    expect(incompleteNeighbor(DAY, "moved", -1)?.id).toBe("todo-1");
  });

  test("returns null at the edges so the buttons disable", () => {
    expect(incompleteNeighbor(DAY, "done-3", 1)).toBeNull();
    expect(incompleteNeighbor(DAY, "done-1", -1)).toBeNull();
  });

  test("does not select the current record itself", () => {
    const only = [record({ id: "solo", unclassified: 2 })];
    expect(incompleteNeighbor(only, "solo", 1)).toBeNull();
    expect(incompleteNeighbor(only, "solo", -1)).toBeNull();
  });

  test("an unknown record has no neighbors", () => {
    expect(incompleteNeighbor(DAY, "ghost", 1)).toBeNull();
    expect(incompleteNeighbor(DAY, "ghost", -1)).toBeNull();
  });
});
