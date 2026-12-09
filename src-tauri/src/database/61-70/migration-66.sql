-- ============================================================================
-- migration-66   Give `product_events` a tombstone, and use it on the rows a
--                deleted record left behind.
-- ============================================================================
-- Deleting a record used to hard-delete the `product_events` rows it owned and
-- rewrite `stocks` by hand. Two rules made that impossible to keep:
--
--   * `product_events` is append-only on the wire, and the scoped product sync
--     sends every event of a product (`docs/SYNC-V2-ONE-PRODUCT.md`), so the
--     erased rows came straight back — while the record itself stayed a tombstone
--     nobody can open;
--   * `stocks` is a fold of that journal (§8.7), so from then on every fold put
--     the dead record's movement back: stock that was never bought.
--
-- The fix is a real soft delete on the event: the row keeps its identity and its
-- payload, and gains `product_event_deleted_at`. The merge rule for
-- `product_event` gains exactly one edit — a delete always wins (§5.3) — and the
-- fold, the cost statement and the product page all leave voided events out.
--
-- This migration adds the column and applies it to the rows that are already in
-- that state: every event whose record is a tombstone is dead, whatever the old
-- delete did or did not erase locally. That is the repair for the devices that
-- pulled the erased rows back — and, because the rows go out dirty, it is also
-- what teaches the server about them.
--
-- The pass runs once, so the two merges keep doing it afterwards: a record's
-- tombstone voids its live events as the page lands, and a product page voids an
-- event whose record is already a tombstone (`voidEventsOfRecordsStatement` and
-- `voidOrphanEventsStatement` in `src/services/sync/sql.ts`). A device
-- that upgrades before it has heard about a delete is covered by that, not by
-- this file.
--
-- What it does, in order:
--
--   1. adds the column;
--   2. tombstones the events of already-deleted records, dirty so they are
--      pushed (the tombstone is a change like any other);
--   3. puts the cached lots back: subtracts the movement just struck out,
--      restores the cost the surviving events state, and drops a lot whose
--      events were all voided.
--
-- It never deletes an event: the journal is the audit, and another till may not
-- have heard about the delete yet.
-- ============================================================================

PRAGMA foreign_keys = OFF;      -- no-op under sqlx; kept so the file also runs in the CLI
PRAGMA busy_timeout = 30000;


-- ----------------------------------------------------------------------------
-- 1. The tombstone.
-- ----------------------------------------------------------------------------
ALTER TABLE product_events ADD COLUMN product_event_deleted_at INTEGER;


-- ----------------------------------------------------------------------------
-- 2. The events of a record that is already a tombstone.
-- ----------------------------------------------------------------------------
-- The timestamp is the record's own, so the pair reads as one fact, and
-- `product_event_sync_at` goes back to NULL: a tombstone the server has not seen
-- is owed exactly like any other local change.
UPDATE product_events
   SET product_event_deleted_at = (
         SELECT r.record_deleted_at
           FROM records r
          WHERE r.record_id = product_events.record_id),
       product_event_sync_at = NULL
 WHERE record_id IS NOT NULL
   AND product_event_deleted_at IS NULL
   AND EXISTS (
         SELECT 1 FROM records r
          WHERE r.record_id = product_events.record_id
            AND r.record_deleted_at IS NOT NULL);


-- ----------------------------------------------------------------------------
-- 3. The cached lots.
-- ----------------------------------------------------------------------------
-- Only the lots that just lost an event are touched, and only by the movement
-- that event carried: replaying the whole journal would lose an opening balance a
-- migration once wrote straight into `stocks` (no event ever described it).
CREATE TEMP TABLE _void_lot (
  stock_id   TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  delta      INTEGER NOT NULL
);

INSERT INTO _void_lot (stock_id, product_id, delta)
SELECT stock_id, MAX(product_id), SUM(product_event_value)
  FROM product_events
 WHERE stock_id IS NOT NULL AND product_event_deleted_at IS NOT NULL
 GROUP BY stock_id;

-- `stock_capital` is the newest surviving event that still *states* a cost — the
-- fold's own rule (`journalCapitalSql`): a delta-0 statement outranks a movement,
-- `rowid` breaks what is left. With nothing left to state one, the lot keeps what
-- its row already carries.
UPDATE stocks
   SET stock_value = stock_value - (
         SELECT l.delta FROM _void_lot l WHERE l.stock_id = stocks.stock_id),
       stock_capital = COALESCE(
         (SELECT c.product_event_capital
            FROM product_events c
           WHERE c.stock_id = stocks.stock_id
             AND c.product_event_deleted_at IS NULL
             AND (c.product_event_value = 0 OR c.product_event_capital <> 0)
           ORDER BY c.product_event_created_at DESC,
                    CASE WHEN c.product_event_value = 0 THEN 0 ELSE 1 END,
                    c.rowid DESC
           LIMIT 1),
         stock_capital),
       stock_updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE stock_id IN (SELECT stock_id FROM _void_lot);

-- A lot the deleted record opened nets to zero and has no live event left: the
-- fold does not re-create it, so the row goes here too. A lot still holding stock
-- — a pre-journal balance, or movements from other records — keeps its row.
DELETE FROM stocks
 WHERE stock_id IN (SELECT stock_id FROM _void_lot)
   AND stock_value = 0
   AND NOT EXISTS (
         SELECT 1 FROM product_events e
          WHERE e.stock_id = stocks.stock_id
            AND e.product_event_deleted_at IS NULL);

DROP TABLE _void_lot;
