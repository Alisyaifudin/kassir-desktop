import { describe, expect, test } from "bun:test";
import { canViewLine, linesById } from "./record-lines";

const categories = [
  { id: "c-jual", builtin: true },
  { id: "c-custom", builtin: false },
];
const lines = linesById([
  { lineId: "l1", source: "listing", categoryId: "c-jual", auto: false, sourceRev: 1 },
  { lineId: "l2", source: "listing", categoryId: "c-custom", auto: false, sourceRev: 1 },
  { lineId: "e1", source: "extra", categoryId: "c-jual", auto: false, sourceRev: 1 },
  { lineId: "e2", source: "extra", categoryId: "c-custom", auto: false, sourceRev: 1 },
]);

describe("record line permissions", () => {
  test("basic sees only lines in built-in categories", () => {
    const access = { basic: true, full: false };
    expect(canViewLine("l1", lines, categories, access)).toBe(true);
    expect(canViewLine("e1", lines, categories, access)).toBe(true);
    expect(canViewLine("l2", lines, categories, access)).toBe(false);
    expect(canViewLine("e2", lines, categories, access)).toBe(false);
    expect(canViewLine("unclassified", lines, categories, access)).toBe(false);
  });

  test("full sees every line, including custom and unclassified", () => {
    const access = { basic: true, full: true };
    expect(canViewLine("l1", lines, categories, access)).toBe(true);
    expect(canViewLine("l2", lines, categories, access)).toBe(true);
    expect(canViewLine("e2", lines, categories, access)).toBe(true);
    expect(canViewLine("unclassified", lines, categories, access)).toBe(true);
  });

  test("neither permission hides all lines", () => {
    const access = { basic: false, full: false };
    expect(canViewLine("l1", lines, categories, access)).toBe(false);
    expect(canViewLine("e1", lines, categories, access)).toBe(false);
  });
});
