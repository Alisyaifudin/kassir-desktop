import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { makeTestDatabase } from "../db/test-support";
import { activityOver } from "../activity/test-support";
import { ProductLive } from "../product/live";
import { RecordLive } from "./live";
import { RecordService } from ".";

/**
 * `lineNames` feeds the day list's in-memory search index: it has to return
 * every listing and extra name on records inside the half-open day, skip
 * tombstoned records, and nothing from another day.
 */
function setup() {
  const { db, layer } = makeTestDatabase();
  const base = Layer.mergeAll(layer, activityOver(layer));
  const productLayer = ProductLive.pipe(Layer.provide(base));
  const recordLayer = RecordLive.pipe(Layer.provide(Layer.mergeAll(base, productLayer)));

  db.exec(`
    INSERT INTO records (
      record_id, record_created_at, record_paid_at, record_rounding,
      record_cashier, record_mode, record_pay, record_note, record_fix,
      record_customer_name, record_customer_phone, record_sub_total,
      record_total, record_updated_at, record_deleted_at
    ) VALUES
      ('r1', 1000, 1000, 0, 'Kasir', 'incoming', 30000, '', 0, '', '', 30000, 30000, 1000, NULL),
      ('r2', 2000, 2000, 0, 'Kasir', 'incoming', 10000, '', 0, '', '', 10000, 10000, 2000, NULL),
      ('gone', 1500, 1500, 0, 'Kasir', 'incoming', 10000, '', 0, '', '', 10000, 10000, 1500, 1600),
      ('next', 5000, 5000, 0, 'Kasir', 'incoming', 10000, '', 0, '', '', 10000, 10000, 5000, NULL);
    INSERT INTO record_listings (
      record_listing_id, record_listing_group_id, record_id, product_event_id,
      product_id, record_listing_name, record_listing_kind, record_listing_unit,
      record_listing_price, record_listing_qty, record_listing_capital,
      record_listing_total
    ) VALUES
      ('l1', 'g1', 'r1', NULL, NULL, 'Kopi Susu', 'pcs', 1, 20000, 1, 10000, 20000),
      ('l2', 'g2', 'r1', NULL, NULL, 'Teh Manis', 'pcs', 1, 10000, 1, 5000, 10000),
      ('l3', 'g3', 'gone', NULL, NULL, 'Rusak', 'pcs', 1, 10000, 1, 5000, 10000),
      ('l4', 'g4', 'next', NULL, NULL, 'Besok', 'pcs', 1, 10000, 1, 5000, 10000);
    INSERT INTO record_extras (
      record_extra_id, record_extra_name, record_id, record_extra_value,
      record_extra_eff, record_extra_kind
    ) VALUES
      ('e1', 'Ongkos Kirim', 'r1', 5000, 5000, 'number'),
      ('e2', 'Diskon', 'r2', 1000, -1000, 'number');
  `);

  return recordLayer;
}

function lineNames(layer: Layer.Layer<RecordService>, start: number, end: number) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const record = yield* RecordService;
      return yield* record.get.lineNames(start, end);
    }).pipe(Effect.provide(layer)),
  );
}

describe("RecordService.get.lineNames", () => {
  test("returns listings and extras for the day, newest record first", async () => {
    const layer = setup();
    const lines = await lineNames(layer, 0, 3000);

    expect(lines).toEqual([
      { recordId: "r2", kind: "extra", name: "Diskon" },
      { recordId: "r1", kind: "extra", name: "Ongkos Kirim" },
      { recordId: "r1", kind: "listing", name: "Kopi Susu" },
      { recordId: "r1", kind: "listing", name: "Teh Manis" },
    ]);
  });

  test("excludes records outside the range", async () => {
    const layer = setup();
    expect(await lineNames(layer, 3000, 6000)).toEqual([
      { recordId: "next", kind: "listing", name: "Besok" },
    ]);
  });
});
