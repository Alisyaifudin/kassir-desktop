// The scope predicate is a file, not a constant: the Rust graph builder
// (`src-tauri/src/graph.rs`) reads the same one with `include_str!`.
import SCOPE_FILE from "./scope.sql?raw";

/** The clause `scopeAll` lifts — named so the two variants cannot drift apart. */
const FLAG_CLAUSE = "AND ({r}record_flag & 1) = 0";

/**
 * The file with its comments gone, its alias substituted, and its whitespace run.
 *
 * Stripping is not cosmetic. The fragment is spliced in directly after a
 * `WHERE`, so a leading `--` would comment out the clause it belongs to.
 */
function render(file: string, alias: "" | "r."): string {
  return file
    .replace(/--[^\n]*/g, " ")
    .replace(/\{r\}/g, alias)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * `scope.sql`, with its alias substituted and its comments removed.
 *
 * Every reader is derived from these few functions rather than holding its own
 * copy, so that a third reader — the report — cannot quietly acquire a slightly
 * different scope. `report/live.ts` used to be the third reader; the moment two
 * files each hold their own `scope()`, a fix to `scope.sql`'s substitutions
 * reaches one of them.
 */
export function scope(alias: "" | "r."): string {
  return render(SCOPE_FILE, alias);
}

/** The fragment for a query that aliases `records` as `r`. */
export const SCOPE_R = scope("r.");

/** The fragment for a query that reads `records` unaliased. */
export const SCOPE_PLAIN = scope("");

/**
 * The same records, with the `record_flag` bit 0 rule **lifted**.
 *
 * Bit 0 means "this record sold nothing": a hand-typed `/transaction` row, or the
 * extras-only twin a sale's `dual` charge commits (see `FLAGS.md`). The figures
 * want it gone — a report that counted a twin beside the sale it mirrors would be
 * counting one charge twice.
 *
 * The *classifier* wants it back. Every record with no listing is bit 0, so a rail
 * that filters bit 0 can never show one, while `/records` (which deliberately does
 * not filter) shows them all — one screen listing records the other pretends do
 * not exist. This variant keeps the three rules that decide *when* a record
 * belongs to a day, and drops only the one that decides *what* it is.
 *
 * Read by the day's rail and the progress counter; the money still uses `scope()`.
 */
export function scopeAll(alias: "" | "r."): string {
  return render(SCOPE_FILE.replace(FLAG_CLAUSE, ""), alias);
}

/** The fragment for a query that aliases `records` as `r.`, bit 0 included. */
export const SCOPE_R_ALL = scopeAll("r.");
