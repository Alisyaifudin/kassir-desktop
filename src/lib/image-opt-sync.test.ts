import { describe, expect, test } from "bun:test";
import { optimizeChangedGroups, verifyChangedGroups } from "./image-opt-sync";

describe("image optimizer sync notifications", () => {
  test("a run that retargeted rows announces product, never file-only work", () => {
    expect(optimizeChangedGroups({ converted: 1, renamed: 0 })).toEqual(["product"]);
    expect(optimizeChangedGroups({ converted: 0, renamed: 2 })).toEqual(["product"]);
    // Leaked files/reclaimed bytes are not synced rows.
    expect(optimizeChangedGroups({ converted: 0, renamed: 0 })).toEqual([]);
  });

  test("a verify repair can touch both gallery images and combo covers", () => {
    expect(verifyChangedGroups({ repaired: 3 })).toEqual(["product", "combo"]);
    expect(verifyChangedGroups({ repaired: 0 })).toEqual([]);
  });
});
