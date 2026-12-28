import { describe, expect, test } from "bun:test";
import {
  ACTION_GROUP,
  ACTIVITY_ACTION_DEFS,
  ACTIVITY_ACTIONS,
  ACTIVITY_GROUPS,
  actionDetailDoc,
  actionsInGroups,
} from "./actions";

describe("activity action registry", () => {
  test("keys are unique, lower snake with a domain prefix", () => {
    const keys = ACTIVITY_ACTION_DEFS.map((def) => def.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
  });

  test("every action belongs to a known group and every group has an action", () => {
    const groups = new Set<string>(ACTIVITY_GROUPS.map((group) => group.id));
    const used = new Set<string>();
    for (const def of ACTIVITY_ACTION_DEFS) {
      expect(groups.has(def.group)).toBe(true);
      used.add(def.group);
    }
    expect([...groups].filter((group) => !used.has(group))).toEqual([]);
  });

  test("ACTION_GROUP agrees with the definitions", () => {
    for (const def of ACTIVITY_ACTION_DEFS) expect(ACTION_GROUP[def.key]).toBe(def.group);
  });

  test("actionsInGroups expands in registry order and ignores unknowns", () => {
    const record = actionsInGroups(["record"]);
    expect(record).toContain("record.sale");
    expect(record).toContain("record.delete");
    expect(record.every((action) => ACTION_GROUP[action] === "record")).toBe(true);
    expect(actionsInGroups([])).toEqual([]);
    // Unknown group ids are filtered out rather than throwing (archives/URLs can
    // carry a group a newer build had).
    expect(actionsInGroups(["nope" as never, "auth"])).toEqual(
      ACTIVITY_ACTIONS.filter((action) => ACTION_GROUP[action] === "auth"),
    );
  });

  test("every action documents its detail payload", () => {
    for (const def of ACTIVITY_ACTION_DEFS) {
      expect(actionDetailDoc(def.key)).toBe(def.detail);
      expect(def.detail.length).toBeGreaterThan(0);
    }
    expect(actionDetailDoc("nope.nope")).toBeNull();
  });
});
