/**
 * SQL for every sync group — the statements the pull side merges with, the push
 * side reads from, and the reset path clears.
 *
 * Every statement is generated from the column dictionaries in `schema.ts`, so a
 * column added to a dictionary travels in both directions without a second place
 * to hand-edit. Nothing here knows an entity by name; the caller passes the def.
 *
 * The guards are deliberate. The merge decision is made in TypeScript against a
 * row read moments earlier, but a cashier can edit that row between the read and
 * the write, so each write repeats the comparison in SQL — the row that lands is
 * the one that is still newest, whichever side of the race it came from.
 *
 * An aggregate is one unit: the header upsert and the wholesale replacement of
 * its child sets are guarded by the header clock the incoming frame carried, so
 * a concurrent local edit cannot leave a newer header with an older child set.
 */
import type { Statement } from "../db";
import {
  GROUPS,
  childrenOf,
  idOf,
  type ChildDef,
  type EntityDef,
  type SyncGroup,
  type WireChildren,
  type WireRow,
} from "./schema";

/** Columns written on insert, including the client-only sync marker. */
function insertColumns(def: EntityDef): string[] {
  return [...def.columns, def.syncAt];
}

/** Columns assigned on conflict — everything that can move. */
function updateColumns(def: EntityDef): string[] {
  return insertColumns(def).filter((column) => column !== def.pk);
}

function placeholders(count: number): string {
  return Array.from({ length: count }, (_, index) => `$${index + 1}`).join(", ");
}

function assignments(def: EntityDef): string {
  return updateColumns(def)
    .map((column) => `${column} = excluded.${column}`)
    .join(", ");
}

/** The row's values in canonical order, then the sync marker. */
function rowBindings(def: EntityDef, row: WireRow, syncAt: number): (string | number | null)[] {
  return [...def.columns.map((column) => row[column] ?? null), syncAt];
}

/**
 * The `WHERE` that decides whether an incoming row may replace the stored one.
 *
 * For an ordinary row it is the clock. For a row with an `authority` column it is
 * the rank first and the clock on a tie — the same rule `decide` applies in
 * TypeScript, repeated here because a cashier can write between the read and the
 * write (§5.2).
 */
function incomingWins(def: EntityDef): string {
  const clock = def.updatedAt ?? def.pk;
  if (def.authority === undefined) return `excluded.${clock} > ${def.table}.${clock}`;
  const rank = def.authority;
  return `(excluded.${rank} < ${def.table}.${rank}
      OR (excluded.${rank} = ${def.table}.${rank} AND excluded.${clock} > ${def.table}.${clock}))`;
}

/**
 * Inserts a pulled row, or overwrites the local one when the incoming clock is
 * strictly newer (§5.2). A tie keeps the local row — the server applies the same
 * comparison, so a tie can only mean the two copies are the same change.
 *
 * `ON CONFLICT … DO UPDATE`, never `INSERT OR REPLACE`: replacing a pocket
 * deletes it first, and `money.pocket_id ON DELETE CASCADE` would take its money
 * rows with it.
 */
export function upsertIfNewerStatement(def: EntityDef, row: WireRow, syncAt: number): Statement {
  const columns = insertColumns(def);
  return {
    sql: `INSERT INTO ${def.table} (${columns.join(", ")}) VALUES (${placeholders(columns.length)})
      ON CONFLICT(${def.pk}) DO UPDATE SET ${assignments(def)}
      WHERE ${incomingWins(def)}`,
    bindings: rowBindings(def, row, syncAt),
  };
}

/**
 * Append-only insert (`product_event`): the id is the whole identity, so an
 * existing row is left exactly as it is (§5.3).
 */
export function insertIfAbsentStatement(def: EntityDef, row: WireRow, syncAt: number): Statement {
  const columns = insertColumns(def);
  return {
    sql: `INSERT INTO ${def.table} (${columns.join(", ")}) VALUES (${placeholders(columns.length)})
      ON CONFLICT(${def.pk}) DO NOTHING`,
    bindings: rowBindings(def, row, syncAt),
  };
}

/**
 * Applies a pulled tombstone to a journal row (§5.3).
 *
 * The tombstone is the one edit an event has: the payload is immutable, so only
 * `*_deleted_at` (and the sync marker) may move, and only onto a row that is
 * still live. A targeted `UPDATE` rather than the row upsert, because there is no
 * clock to compare and nothing else on the row can change.
 *
 * `syncAt` is the seq the frame carried: the delete is a change like any other,
 * so its own seq is what marks this device as having it.
 */
export function voidEventStatement(def: EntityDef, row: WireRow, syncAt: number): Statement {
  const deletedAt = def.deletedAt;
  if (deletedAt === null) {
    return markSyncedStatement(def, idOf(def, row), syncAt, 0);
  }
  return {
    sql: `UPDATE ${def.table} SET ${deletedAt} = $1, ${def.syncAt} = $2
      WHERE ${def.pk} = $3 AND ${deletedAt} IS NULL`,
    bindings: [row[deletedAt] ?? null, syncAt, String(row[def.pk])],
  };
}

/**
 * Writes the server's row over the local one, unconditionally except for one
 * guard: the local row must not have been edited after the frame was uploaded.
 *
 * This is merge point C (§5.8). For `money` it is the only path that can repair
 * a row whose immutable column a buggy build changed: the server's copy wins, so
 * the local row is rewritten even though its clock says otherwise.
 */
export function forceUpsertStatement(
  def: EntityDef,
  row: WireRow,
  syncAt: number,
  since: number,
): Statement {
  const columns = insertColumns(def);
  const clock = def.updatedAt ?? def.pk;
  // The server's copy won the push, so it overwrites the local one unless the
  // local row was edited *after* the frame left (`clock <= since`). A more
  // authoritative incoming row (a human's classification) is written even then;
  // a less authoritative one never overwrites a newer local decision.
  const guard =
    def.authority === undefined
      ? `${def.table}.${clock} <= $${columns.length + 1}`
      : `(excluded.${def.authority} < ${def.table}.${def.authority}
          OR (excluded.${def.authority} = ${def.table}.${def.authority}
              AND ${def.table}.${clock} <= $${columns.length + 1}))`;
  return {
    sql: `INSERT INTO ${def.table} (${columns.join(", ")}) VALUES (${placeholders(columns.length)})
      ON CONFLICT(${def.pk}) DO UPDATE SET ${assignments(def)}
      WHERE ${guard}`,
    bindings: [...rowBindings(def, row, syncAt), since],
  };
}

/**
 * Marks a row the server already has as synced, without rewriting it.
 *
 * Guarded by the same clock: a row edited while its frame was in flight keeps its
 * `NULL` marker and is pushed again on the next pass (§4.12).
 */
export function markSyncedStatement(
  def: EntityDef,
  id: string,
  seq: number,
  since: number,
): Statement {
  const clock = def.updatedAt;
  if (clock === null) {
    // Append-only rows have no clock to compare: their ack applies unconditionally
    // (§4.12 — nothing can be lost, the id is the whole row).
    return {
      sql: `UPDATE ${def.table} SET ${def.syncAt} = $1 WHERE ${def.pk} = $2`,
      bindings: [seq, id],
    };
  }
  return {
    sql: `UPDATE ${def.table} SET ${def.syncAt} = $1
      WHERE ${def.pk} = $2 AND ${clock} <= $3`,
    bindings: [seq, id, since],
  };
}

/** `del` frames (§6): the row is gone, so delete the local one. */
export function deleteRowStatement(def: EntityDef, id: string): Statement {
  return { sql: `DELETE FROM ${def.table} WHERE ${def.pk} = $1`, bindings: [id] };
}

/** `SELECT` of the local rows for a set of ids, in canonical order. */
export function selectByIdsSql(
  def: EntityDef,
  ids: readonly string[],
): { sql: string; bindings: (string | number | null)[] } {
  const list = ids.map((_, index) => `$${index + 1}`).join(", ");
  return {
    sql: `SELECT ${def.columns.join(", ")} FROM ${def.table} WHERE ${def.pk} IN (${list})`,
    bindings: [...ids],
  };
}

/**
 * The rows this device still owes the server (§4.1), in the group's order.
 *
 * `*_sync_at IS NULL` is the whole dirty flag: a local write clears it, an ack
 * sets it to the server's `seq`.
 */
export function selectUnsyncedSql(def: EntityDef, limit: number): string {
  return `SELECT ${def.columns.join(", ")} FROM ${def.table}
    WHERE ${def.syncAt} IS NULL
    ORDER BY ${def.order}
    LIMIT ${limit}`;
}

/** How many rows an entity still owes the server, for progress reporting. */
export function countUnsyncedSql(def: EntityDef): string {
  return `SELECT COUNT(*) AS total FROM ${def.table} WHERE ${def.syncAt} IS NULL`;
}

/**
 * The dirty rows of **one product** (`SYNC-V2-ONE-PRODUCT.md` §3.4).
 *
 * Every entity in the product group carries `product_id` — for `product` it is
 * the primary key — so the same predicate scopes the header and its baggage. The
 * order and the dirty flag are the full push's: a scoped push is the same batch
 * shape, just narrowed.
 */
export function selectUnsyncedProductSql(
  def: EntityDef,
  limit: number,
): string {
  return `SELECT ${def.columns.join(", ")} FROM ${def.table}
    WHERE ${def.syncAt} IS NULL AND product_id = $1
    ORDER BY ${def.order}
    LIMIT ${limit}`;
}

/**
 * Whether a row of this entity belongs to exactly one product.
 *
 * The scoped product routes (`docs/SYNC-V2-ONE-PRODUCT.md` §1.1) define the
 * baggage of `P` as "every row whose current `product_id` is `P`", which works
 * for every entity that carries a `product_id`. `category` does not: a category is
 * a shared label, not a child, and the same row belongs to every product filed
 * under it. So it is skipped by a scoped push and left to the full group cycle —
 * a link that arrives through the scoped route simply names a category this device
 * (or the server) has not received yet, which §7.2 tolerates.
 */
export function inProductScope(def: EntityDef): boolean {
  return def.columns.includes("product_id");
}

/** How many rows one product still owes the server, for progress reporting. */
export function countUnsyncedProductSql(def: EntityDef): string {
  return `SELECT COUNT(*) AS total FROM ${def.table}
    WHERE ${def.syncAt} IS NULL AND product_id = $1`;
}

// ============================================================================
// The aggregate (record, combo) (§5.5, §8.8)
// ============================================================================

/**
 * Deletes one child set for an aggregate, but only while the header still carries
 * the clock the incoming aggregate had. After the header upsert that is exactly
 * the condition "the incoming aggregate won"; a concurrent local edit bumps the
 * header past it and the child set is left alone.
 */
function deleteChildrenStatement(
  child: ChildDef,
  def: EntityDef,
  parentId: string,
  clock: number,
): Statement {
  const scope =
    child.via === "parent" || child.link === undefined
      ? `${child.parent} = $1`
      : `${child.parent} IN (SELECT ${child.parent} FROM ${child.link.table} WHERE ${child.link.parent} = $1)`;
  const clockCol = def.updatedAt ?? def.pk;
  return {
    sql: `DELETE FROM ${child.table} WHERE ${scope}
      AND EXISTS (
        SELECT 1 FROM ${def.table} WHERE ${def.pk} = $1 AND ${clockCol} = $2
      )`,
    bindings: [parentId, clock],
  };
}

/**
 * Inserts one child row, guarded by the same header clock so a stale child set
 * cannot land over a newer header.
 *
 * A child that reaches its aggregate through `parent` has that column filled in
 * here; a `discounts` row names its listing instead, and the listing names the
 * record.
 */
function insertChildStatement(
  child: ChildDef,
  def: EntityDef,
  row: WireRow,
  parentId: string,
  clock: number,
): Statement {
  const columns = child.via === "parent" ? [child.parent, ...child.columns] : [...child.columns];
  const values =
    child.via === "parent"
      ? [parentId, ...child.columns.map((column) => row[column] ?? null)]
      : child.columns.map((column) => row[column] ?? null);
  const placeholdersList = values.map((_, index) => `$${index + 1}`).join(", ");
  const clockCol = def.updatedAt ?? def.pk;
  return {
    sql: `INSERT INTO ${child.table} (${columns.join(", ")})
      SELECT ${placeholdersList}
      WHERE EXISTS (
        SELECT 1 FROM ${def.table} WHERE ${def.pk} = $${values.length + 1} AND ${clockCol} = $${values.length + 2}
      )`,
    bindings: [...values, parentId, clock],
  };
}

/** Child tables in the order an insert must visit them (parents first). */
function childInsertionOrder(children: readonly ChildDef[]): ChildDef[] {
  return [
    ...children.filter((child) => child.via === "parent"),
    ...children.filter((child) => child.via === "listing"),
  ];
}

/** Child tables in the order a delete must visit them (dependants first). */
function childDeletionOrder(children: readonly ChildDef[]): ChildDef[] {
  return [...childInsertionOrder(children)].reverse();
}

/**
 * Drops a `discounts` row whose listing is not in the same aggregate.
 *
 * A discount is reached through its listing, so one with a missing listing cannot
 * be attached to a record locally (and the local key is a real foreign key).
 * §7.3 tolerates the reference; the honest local reading is to keep the rest of
 * the aggregate and drop the unattachable row rather than fail the page.
 */
function sanitizeChildren(children: WireChildren, group: EntityDef["group"]): WireChildren {
  const childDefs = childrenOf(group);
  let next = children;
  for (const child of childDefs) {
    if (child.via !== "listing") continue;
    const link = childDefs.find((candidate) => candidate.pk === child.parent);
    if (link === undefined) continue;
    const rows = next[child.key] ?? [];
    if (rows.length === 0) continue;
    const links = new Set((next[link.key] ?? []).map((row) => String(row[child.parent])));
    const kept = rows.filter((row) => links.has(String(row[child.parent])));
    if (kept.length !== rows.length) next = { ...next, [child.key]: kept };
  }
  return next;
}

/**
 * Replaces a record's whole aggregate: the header (if the incoming clock is
 * newer) and all five child sets, in one transaction (§5.5).
 *
 * A child omitted from `children` is deleted: the sets are replaced wholesale,
 * not merged.
 */
export function upsertAggregateStatements(
  def: EntityDef,
  header: WireRow,
  children: WireChildren,
  seq: number,
): Statement[] {
  const id = String(header[def.pk]);
  const clock = Number(header[def.updatedAt ?? def.pk]);
  const incoming = sanitizeChildren(children, def.group);
  const childDefs = childrenOf(def.group);
  const statements: Statement[] = [upsertIfNewerStatement(def, header, seq)];
  for (const child of childDeletionOrder(childDefs)) {
    statements.push(deleteChildrenStatement(child, def, id, clock));
  }
  for (const child of childInsertionOrder(childDefs)) {
    for (const row of incoming[child.key] ?? []) {
      statements.push(insertChildStatement(child, def, row, id, clock));
    }
  }
  return statements;
}

/**
 * Writes the server's winning aggregate over the local one (merge point C),
 * guarded only by the clock this device uploaded (§4.12).
 */
export function forceAggregateStatements(
  def: EntityDef,
  header: WireRow,
  children: WireChildren,
  seq: number,
  since: number,
): Statement[] {
  const id = String(header[def.pk]);
  const clock = Number(header[def.updatedAt ?? def.pk]);
  const incoming = sanitizeChildren(children, def.group);
  const childDefs = childrenOf(def.group);
  const statements: Statement[] = [forceUpsertStatement(def, header, seq, since)];
  for (const child of childDeletionOrder(childDefs)) {
    statements.push(deleteChildrenStatement(child, def, id, clock));
  }
  for (const child of childInsertionOrder(childDefs)) {
    for (const row of incoming[child.key] ?? []) {
      statements.push(insertChildStatement(child, def, row, id, clock));
    }
  }
  return statements;
}

/** Marks a record synced without rewriting it — the `applied`/`noop` ack. */
export function markAggregateSyncedStatement(
  def: EntityDef,
  id: string,
  seq: number,
  since: number,
): Statement {
  return markSyncedStatement(def, id, seq, since);
}

/** The dirty aggregate headers, oldest clock first, within the frame bound. */
export function selectUnsyncedAggregateSql(def: EntityDef, limit: number): string {
  return `SELECT ${def.columns.join(", ")} FROM ${def.table}
    WHERE ${def.syncAt} IS NULL
    ORDER BY ${def.order}
    LIMIT ${limit}`;
}

/** Reads one aggregate's child sets, in canonical order. */
export function selectChildrenSql(child: ChildDef): string {
  if (child.via === "listing" && child.link !== undefined) {
    return `SELECT d.${child.columns.join(", d.")} FROM ${child.table} d
      JOIN ${child.link.table} l ON l.${child.parent} = d.${child.parent}
      WHERE l.${child.link.parent} = $1
      ORDER BY d.${child.pk}`;
  }
  return `SELECT ${child.columns.join(", ")} FROM ${child.table}
    WHERE ${child.parent} = $1
    ORDER BY ${child.pk}`;
}

/** Reads many aggregates' children at once, for a pull page's local comparison. */
export function selectChildrenByRecordsSql(child: ChildDef, count: number): string {
  const list = Array.from({ length: count }, (_, index) => `$${index + 1}`).join(", ");
  if (child.via === "listing" && child.link !== undefined) {
    return `SELECT l.${child.link.parent} AS parent_key, d.${child.columns.join(", d.")} FROM ${child.table} d
      JOIN ${child.link.table} l ON l.${child.parent} = d.${child.parent}
      WHERE l.${child.link.parent} IN (${list})
      ORDER BY l.${child.link.parent}, d.${child.pk}`;
  }
  return `SELECT ${child.parent} AS parent_key, ${child.columns.join(", ")} FROM ${child.table}
    WHERE ${child.parent} IN (${list})
    ORDER BY ${child.parent}, ${child.pk}`;
}

/** Deletes an aggregate and all its children (`del` frames, §6). */
export function deleteAggregateStatements(def: EntityDef, id: string): Statement[] {
  const statements: Statement[] = [];
  for (const child of childDeletionOrder(childrenOf(def.group))) {
    const scope =
      child.via === "parent" || child.link === undefined
        ? `${child.parent} = $1`
        : `${child.parent} IN (SELECT ${child.parent} FROM ${child.link.table} WHERE ${child.link.parent} = $1)`;
    statements.push({ sql: `DELETE FROM ${child.table} WHERE ${scope}`, bindings: [id] });
  }
  statements.push({ sql: `DELETE FROM ${def.table} WHERE ${def.pk} = $1`, bindings: [id] });
  return statements;
}

// ============================================================================
// The product stock projection (§8.7)
// ============================================================================

/** Bound on one `IN (...)` list, well under SQLite's variable cap. */
const LIST_CHUNK = 200;

function listChunks(ids: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let start = 0; start < ids.length; start += LIST_CHUNK) {
    out.push(ids.slice(start, start + LIST_CHUNK));
  }
  return out;
}

/**
 * A lot's cost as the journal states it — the one rule both the fold and the
 * drift report read it with.
 *
 * An event *states* a capital when it moves no stock (`product_event_value = 0`:
 * a correction is a delta-0 event, and `adjustStatements` writes one whenever the
 * cost changes) or when it carried a cost while moving stock. A stock-moving event
 * with capital `0` says nothing — an oversold lot opened with no cost to copy, a
 * bonus line — and must not zero out a lot that was bought for 5000.
 *
 * `0` itself is a statement when a delta-0 event carries it: zeroing a lot's cost
 * by hand is a real edit, and the first rule that only looked at non-zero capitals
 * silently reverted it to the price on the next sync. Among events stamped with the
 * same `now` (one commit writes several), a delta-0 statement outranks a movement,
 * and the insertion order breaks what is left, so every device folds the same
 * answer.
 *
 * `stockId` is a column reference — `e.stock_id` in the fold, `s.stock_id` in the
 * drift report — and `fallback` is what to use when no event says anything.
 *
 * Only a live event states anything: a voided one (§6.3) is history, and its cost
 * must not outrank the movement that is still standing.
 */
export function journalCapitalSql(stockId: string, fallback: string): string {
  return `COALESCE(
    (SELECT c.product_event_capital
       FROM product_events c
      WHERE c.stock_id = ${stockId}
        AND c.product_event_deleted_at IS NULL
        AND (c.product_event_value = 0 OR c.product_event_capital <> 0)
      ORDER BY c.product_event_created_at DESC,
               CASE WHEN c.product_event_value = 0 THEN 0 ELSE 1 END,
               c.rowid DESC
      LIMIT 1),
    ${fallback}
  )`;
}

/**
 * Rebuilds the local `stocks` cache from the append-only journal.
 *
 * `stocks` is not synced: it is a projection of `product_events` (§8.7). A device
 * that pulls events has to fold them back into lots, or its catalogue would show
 * no stock for a product another till sold. The replay is per lot:
 *
 * - `stock_value` = the sum of the lot's signed deltas;
 * - `stock_capital` = what the journal states, per `journalCapitalSql`;
 * - `stock_created_at` = the oldest event's time.
 *
 * Only **live** events count. A voided event (its record was deleted, §6.3) is
 * still in the journal — the wire has no way to remove a row — but it is not a
 * movement any more, so it is left out of the sum, out of the cost statement, and
 * out of the choice of which event is a lot's newest. A lot whose events are all
 * voided is therefore not re-inserted, which is what drops the lot a deleted
 * purchase opened.
 *
 * Only lots that have at least one **live** event are touched, so a lot the
 * journal never described (a pre-journal balance) is left exactly as it is.
 * Products that have not arrived yet are skipped, so a child-before-parent page
 * cannot trip the `stocks.product_id` foreign key.
 *
 * A soft-deleted lot (`stock_deleted_at`) is kept as a tombstone: the live row is
 * rebuilt as usual, while a retired lot is left untouched and is not re-inserted,
 * so neither a recalc nor a sync pull can resurrect it.
 *
 * Idempotent: the delete and the re-insert are in one statement pair, and the
 * fold is over the whole journal for the lot, so re-pulling a page recomputes the
 * same rows.
 */
export function rebuildStockStatements(productIds: readonly string[]): Statement[] {
  const statements: Statement[] = [];
  for (const slice of listChunks(productIds)) {
    if (slice.length === 0) continue;
    const list = slice.map((_, index) => `$${index + 1}`).join(", ");
    statements.push({
      sql: `DELETE FROM stocks
        WHERE product_id IN (${list})
          AND stock_deleted_at IS NULL
          AND stock_id IN (
            SELECT stock_id FROM product_events
            WHERE product_id IN (${list}) AND stock_id IS NOT NULL
          )`,
      bindings: [...slice],
    });
    statements.push({
      // `stock_updated_at` is the newest event's time, not a bound `now`: a
      // local cache timestamp does not need the wall clock, and mixing a bound
      // value into an INSERT…SELECT projection is not portable across drivers.
      sql: `INSERT INTO stocks (
          stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
        )
        SELECT
          e.stock_id,
          e.product_id,
          (SELECT SUM(v.product_event_value) FROM product_events v
            WHERE v.stock_id = e.stock_id AND v.product_event_deleted_at IS NULL),
          ${journalCapitalSql("e.stock_id", "e.product_event_capital")},
          (SELECT MIN(m.product_event_created_at) FROM product_events m WHERE m.stock_id = e.stock_id),
          (SELECT MAX(m.product_event_created_at) FROM product_events m WHERE m.stock_id = e.stock_id)
        FROM product_events e
        WHERE e.stock_id IS NOT NULL
          AND e.product_id IN (${list})
          AND e.product_event_deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM stocks retired
            WHERE retired.stock_id = e.stock_id AND retired.stock_deleted_at IS NOT NULL
          )
          AND EXISTS (SELECT 1 FROM products p WHERE p.product_id = e.product_id)
          AND NOT EXISTS (
            SELECT 1 FROM product_events n
            WHERE n.stock_id = e.stock_id
              AND n.product_event_deleted_at IS NULL
              AND (
                n.product_event_created_at > e.product_event_created_at
                OR (n.product_event_created_at = e.product_event_created_at
                    AND n.product_event_id > e.product_event_id)
              )
          )`,
      bindings: [...slice],
    });
  }
  return statements;
}

/**
 * Tombstones the live journal rows these records own (§5.3, §6.3).
 *
 * This is the repair for a delete this device did not perform: a record's
 * tombstone arriving from another till has already voided its movement over
 * there, and this device has to say the same thing even if it never ran the
 * delete itself. The rows go out dirty, so the tombstone reaches the server like
 * any other change.
 *
 * Idempotent (`IS NULL` guard), so a page that names the same record twice, or a
 * device that already voided them, writes nothing.
 */
export function voidEventsOfRecordsStatement(
  def: EntityDef,
  recordIds: readonly string[],
  at: number,
): Statement[] {
  const deletedAt = def.deletedAt;
  if (deletedAt === null) return [];
  return listChunks(recordIds).map((slice) => ({
    sql: `UPDATE ${def.table} SET ${deletedAt} = $1, ${def.syncAt} = NULL
      WHERE ${deletedAt} IS NULL AND ${def.table}.record_id IN (${slice
        .map((_, index) => `$${index + 2}`)
        .join(", ")})`,
    bindings: [at, ...slice],
  }));
}

/**
 * Tombstones the live journal rows of these products whose record is a tombstone
 * on this device.
 *
 * The product group is pulled before the record group, and a scoped product sync
 * ignores the bookmark, so an event can arrive **after** the tombstone that voids
 * it. Nothing else would repair that: the migration runs once, and the server
 * still serves the row live if no device ever pushed its tombstone. An event
 * under a deleted record is void either way, so the merge says so.
 *
 * This is the one read the product group makes of `records` — visibility of an
event depends on its record's tombstone, and the alternative (a stock figure no
sale explains) is the bug this exists to prevent.
 */
export function voidOrphanEventsStatement(
  def: EntityDef,
  productIds: readonly string[],
): Statement[] {
  const deletedAt = def.deletedAt;
  if (deletedAt === null) return [];
  return listChunks(productIds).map((slice) => ({
    sql: `UPDATE ${def.table} SET
        ${deletedAt} = (SELECT r.record_deleted_at FROM records r
          WHERE r.record_id = ${def.table}.record_id),
        ${def.syncAt} = NULL
      WHERE ${deletedAt} IS NULL
        AND product_id IN (${slice.map((_, index) => `$${index + 1}`).join(", ")})
        AND record_id IN (
          SELECT record_id FROM records WHERE record_deleted_at IS NOT NULL)`,
    bindings: [...slice],
  }));
}

// ============================================================================
// Reset and seeding (§9.8, §13.4)
// ============================================================================

/**
 * Marks every row of the group dirty, keeping its content and its clock.
 *
 * This is both halves of the contract's one procedure: `Sinkronisasi Ulang`
 * (seeding a device) and the automatic re-seed on a pull `400`/`410`. A dirty row
 * stays dirty; a synced one becomes dirty again. Nothing is deleted.
 *
 * The record group marks its headers only — the five child tables have no flag
 * and travel with the header (§9.1).
 */
export function markAllUnsyncedStatements(group: SyncGroup): Statement[] {
  return GROUPS[group].entities.map((def) => ({
    sql: `UPDATE ${def.table} SET ${def.syncAt} = NULL`,
  }));
}

/**
 * Forgets that the server has this device's image bytes (§8.7.1).
 *
 * Part of both re-seeds: a `400`/`410` on the `product` group means the server's
 * copy of that group came from somewhere else, and a server that lost the log may
 * have lost the objects with it — the row's `image_blob_sync_at` would then be a
 * promise about bytes nobody has. Clearing it re-claims them.
 *
 * The re-claim is verified, not blind: the upload pass asks the manifest first, so
 * a gallery the server still holds costs one request and no bodies
 * (`src/services/sync/blob.ts`).
 *
 * Only the marker is cleared: `image_blob_version` and the digest still say which
 * bytes the local file holds, so rows whose clock moved on are fetched instead.
 */
export function forgetUploadedBlobsStatement(): Statement {
  return {
    sql: "UPDATE images SET image_blob_sync_at = NULL WHERE image_deleted_at IS NULL",
  };
}

/**
 * Forgets that the server has this device's combo covers (the combo twin of the
 * statement above).
 *
 * `Sinkronisasi Ulang` re-claims both byte channels or neither: a device that had
 * to be re-seeded has no reason to still trust that the server holds its covers,
 * and a re-claim now costs a manifest read rather than a `PUT` per cover.
 */
export function forgetUploadedComboCoversStatement(): Statement {
  return {
    sql: "UPDATE combos SET combo_cover_blob_sync_at = NULL WHERE combo_deleted_at IS NULL",
  };
}

/**
 * The group's bookmark, written in the same transaction as the page it covers
 * (§9.4.1).
 */
export function bookmarkStatement(group: SyncGroup, seq: number): Statement {
  return {
    sql: `INSERT INTO sync_bookmark (group_name, seq) VALUES ($1, $2)
      ON CONFLICT(group_name) DO UPDATE SET seq = excluded.seq`,
    bindings: [group, seq],
  };
}

/**
 * Replaces the parked-money table with the current park (§7.5).
 *
 * Parked rows are persisted with the bookmark of the page that parked them, so a
 * crash neither loses them nor replays them past their page. The table is small
 * by construction — a park only holds money rows whose pocket has not arrived.
 */
export function parkedStatements(parked: readonly { seq: number; row: WireRow }[]): Statement[] {
  const statements: Statement[] = [{ sql: "DELETE FROM sync_parked_money" }];
  for (const entry of parked) {
    statements.push({
      sql: "INSERT INTO sync_parked_money (money_id, seq, row_json) VALUES ($1, $2, $3)",
      bindings: [String(entry.row["money_id"]), entry.seq, JSON.stringify(entry.row)],
    });
  }
  return statements;
}
