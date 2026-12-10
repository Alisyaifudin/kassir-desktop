/**
 * Guards SQL parameter numbering.
 *
 * Production runs on `sqlx` (through `tauri-plugin-sql`), which binds `$n` by its
 * number. The test backend is `bun:sqlite`, and **it binds by the order the
 * placeholders appear**. A statement written the natural way —
 *
 *   UPDATE tx_methods SET method_id = $2, tx_method_value = $3 WHERE tx_method_id = $1
 *
 * — therefore matched no row in the suites while working in the app: the wrong
 * values landed on the wrong columns, and a payment amount edited in place was
 * never written back, so no test could assert it. It surfaced through a till test
 * that cleared a tender and read the row.
 *
 * So the rule is: number placeholders in the order they appear (`$1`, `$2`, …).
 * Where the `WHERE` clause names the id, it becomes the last placeholder rather
 * than the first. The rule costs nothing on `sqlx` and keeps the two backends
 * agreeing.
 *
 * Scope: the TypeScript-written statements under `src/`. The Rust writers go
 * straight through `sqlx` and are not affected.
 */
import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { readFileSync } from "node:fs";

/** Every placeholder-order problem in one file's SQL, as `line: order`. */
function offenders(source: string): { line: number; order: number[] }[] {
  const found: { line: number; order: number[] }[] = [];
  for (const match of source.matchAll(/`([^`]*)`/gs)) {
    const text = match[1] ?? "";
    if (!text.includes("$1")) continue;
    const order: number[] = [];
    for (const [, digits] of text.matchAll(/\$(\d+)/g)) {
      const value = Number(digits);
      if (!order.includes(value)) order.push(value);
    }
    if (order.join(",") === [...order].sort((a, b) => a - b).join(",")) continue;
    found.push({ line: source.slice(0, match.index).split("\n").length, order });
  }
  return found;
}

describe("SQL placeholders are numbered in the order they appear", () => {
  test("every statement in src/ numbers its parameters ascending", () => {
    const problems: string[] = [];
    for (const path of new Glob("src/**/*.{ts,tsx}").scanSync(".")) {
      if (path.includes(".test.")) continue;
      const source = readFileSync(path, "utf8");
      // `util-*.test.ts` is excluded above; a story or a fixture may still carry SQL.
      for (const { line, order } of offenders(source)) {
        problems.push(`${path}:${line} — appears as ${order.join(", ")}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test("the guard itself notices a reversed statement", () => {
    // The check is a parser, not a promise: prove it fails on the shape that
    // shipped (`WHERE` written last but numbered first).
    expect(offenders("`UPDATE t SET a = $2 WHERE id = $1`")).toEqual([{ line: 1, order: [2, 1] }]);
    expect(offenders("`UPDATE t SET a = $1 WHERE id = $2`")).toEqual([]);
  });
});
