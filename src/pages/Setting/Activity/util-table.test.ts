import { describe, expect, test } from "bun:test";
import { clampPageIndex, pageCountOf, pageRangeOf } from "./util-table";

describe("activity table pagination helpers", () => {
  test("page count is rounded up and never drops below one", () => {
    expect(pageCountOf(0, 50)).toBe(1);
    expect(pageCountOf(1, 50)).toBe(1);
    expect(pageCountOf(50, 50)).toBe(1);
    expect(pageCountOf(51, 50)).toBe(2);
    expect(pageCountOf(1234, 50)).toBe(25);
  });

  test("range is 1-based and inclusive, empty for zero rows", () => {
    expect(pageRangeOf(0, 0, 50)).toEqual({ from: 0, to: 0 });
    expect(pageRangeOf(1234, 0, 50)).toEqual({ from: 1, to: 50 });
    expect(pageRangeOf(1234, 1, 50)).toEqual({ from: 51, to: 100 });
    expect(pageRangeOf(1234, 24, 50)).toEqual({ from: 1201, to: 1234 });
    // A stale page past the end (e.g. after the last archive) reads empty.
    expect(pageRangeOf(20, 3, 50)).toEqual({ from: 0, to: 0 });
  });

  test("clamp pulls a page back inside the surviving pages", () => {
    expect(clampPageIndex(4, 120, 50)).toBe(2);
    expect(clampPageIndex(2, 120, 50)).toBe(2);
    expect(clampPageIndex(-1, 120, 50)).toBe(0);
    expect(clampPageIndex(4, 0, 50)).toBe(0);
  });
});
