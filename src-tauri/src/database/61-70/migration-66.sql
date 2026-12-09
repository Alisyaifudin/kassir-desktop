-- ============================================================================
-- migration-66   Compensate the movements of records that were deleted while the
--                journal lost their events.
-- ============================================================================
-- `record.delete` used to hard-delete the record's `product_events` and rewrite
-- `stocks` by hand. Two things were wrong with that:
--
--   * `product_events` is append-only on the wire (SYNC-V2 §5.3), and the scoped
--     product sync sends **every** event of a product
--     (`docs/SYNC-V2-ONE-PRODUCT.md`), so the erased rows came straight back —
--     while the record itself stayed a tombstone nobody can open.
--   * `stocks` is a projection of that journal (§8.7), so from then on every
--     fold put the dead record's movement back: stock that was never bought,
--     carried by a record that no longer exists.
--
-- The build that ships this migration keeps the events and appends a
-- compensation row per lot instead — same lot, opposite value, the cost the lot
-- had before the record, and an id derived from the original
-- (`voidEventId`, `src/services/product/stock-sql.ts`). This migration writes
-- the compensation the old deletes never wrote, so the devices that still hold
-- those journal rows net them out too, and it repairs their lots here.
--
-- The shape it matches is exactly what the old delete left behind: a
-- soft-deleted record that still owns journal rows, none of which has a
-- compensation yet. The id is derived, so the pass is idempotent and two devices
-- that run it write the *same* rows — the second one's are `noop`s on the server
-- rather than a second reversal.
--
-- What it does, in order:
--
--   1. groups the still-uncompensated movements by lot, with the cost the lot
--      keeps — the newest surviving statement, per the same rule the fold reads
--      a lot's cost with (§8.7);
--   2. appends one compensation per row (`void:<event id>`, stamped with the
--      original's time and record, dirty so it is pushed);
--   3. puts the cached lot back by the movement just struck out.
--
-- It does not touch `products`, and it does not delete a lot: a lot that nets to
-- zero is left holding zero, which is what the fold itself produces.
-- ============================================================================

PRAGMA foreign_keys = OFF;      -- no-op under sqlx; kept so the file also runs in the CLI
PRAGMA busy_timeout = 30000;


-- ----------------------------------------------------------------------------
-- 1. The movements still owed a compensation, per lot.
-- ----------------------------------------------------------------------------
-- `delta` is what the deleted records still move here: compensation already
-- present (a device on the new build voided it, or this migration ran into a
-- half-pushed batch) is excluded, so a second pass subtracts nothing.
--
-- `capital` is what the lot should carry afterwards:
--
--   * the newest event that still *states* a cost — an event of a live record,
--     or one that belongs to no record at all — read with the fold's own rule
--     (`journalCapitalSql`: a delta-0 statement outranks a movement, `rowid`
--     breaks what is left);
--   * failing that, `0` when the deleted records only put stock in: the lot they
--     opened now holds nothing and must not advertise a price;
--   * failing that, the lot's own cost: it predates the journal and is still
--     holding stock the events never described.
CREATE TEMP TABLE _void_lot (
  stock_id   TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  delta      INTEGER NOT NULL,
  capital    REAL NOT NULL
);

INSERT INTO _void_lot (stock_id, product_id, delta, capital)
SELECT
  e.stock_id,
  MAX(e.product_id),
  SUM(e.product_event_value),
  COALESCE(
    (SELECT c.product_event_capital
       FROM product_events c
       LEFT JOIN records cr ON cr.record_id = c.record_id
      WHERE c.stock_id = e.stock_id
        AND (cr.record_id IS NULL OR cr.record_deleted_at IS NULL)
        AND (c.product_event_value = 0 OR c.product_event_capital <> 0)
      ORDER BY c.product_event_created_at DESC,
               CASE WHEN c.product_event_value = 0 THEN 0 ELSE 1 END,
               c.rowid DESC
      LIMIT 1),
    CASE WHEN SUM(e.product_event_value) > 0 THEN 0
         ELSE COALESCE(
           (SELECT s.stock_capital FROM stocks s WHERE s.stock_id = e.stock_id),
           0)
    END
  )
FROM product_events e
JOIN records r ON r.record_id = e.record_id
WHERE r.record_deleted_at IS NOT NULL
  AND e.stock_id IS NOT NULL
  AND e.product_event_id NOT LIKE 'void:%'
  AND NOT EXISTS (
    SELECT 1 FROM product_events v
     WHERE v.product_event_id = 'void:' || e.product_event_id)
GROUP BY e.stock_id;


-- ----------------------------------------------------------------------------
-- 2. The compensations.
-- ----------------------------------------------------------------------------
-- `product_event_sync_at` stays NULL: these rows are owed to the server, exactly
-- like the ones the new delete writes. `created_at` is the original's — a void
-- says the movement never counted, it is not a movement at a later date — and
-- `record_id` keeps the tombstone so the product page can hide both halves with
-- one predicate (`product/live.ts`).
INSERT INTO product_events (
  product_event_id, product_event_created_at, product_event_sync_at,
  product_event_value, product_event_capital, product_id, stock_id, record_id,
  product_event_note
)
SELECT
  'void:' || e.product_event_id,
  e.product_event_created_at,
  NULL,
  -e.product_event_value,
  l.capital,
  e.product_id,
  e.stock_id,
  e.record_id,
  'Batal catatan'
FROM product_events e
JOIN records r ON r.record_id = e.record_id
JOIN _void_lot l ON l.stock_id = e.stock_id
WHERE r.record_deleted_at IS NOT NULL
  AND e.product_event_id NOT LIKE 'void:%'
  AND NOT EXISTS (
    SELECT 1 FROM product_events v
     WHERE v.product_event_id = 'void:' || e.product_event_id);


-- ----------------------------------------------------------------------------
-- 3. The cached lots.
-- ----------------------------------------------------------------------------
-- `stock_updated_at` is a local cache stamp, so the wall clock is right here; the
-- next fold rewrites it from the journal anyway.
UPDATE stocks
   SET stock_value = stock_value - (
         SELECT l.delta FROM _void_lot l WHERE l.stock_id = stocks.stock_id),
       stock_capital = (
         SELECT l.capital FROM _void_lot l WHERE l.stock_id = stocks.stock_id),
       stock_updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE stock_id IN (SELECT stock_id FROM _void_lot);

DROP TABLE _void_lot;
