import { describe, expect, test } from "bun:test";
import { Effect, Layer } from "effect";
import { recalcDiscounts } from "~/lib/purchase";
import { makeTestDatabase } from "../db/test-support";
import { activityOver } from "../activity/test-support";
import { ImageLive } from "../image/live";
import { ProductLive } from "../product/live";
import { ProductService } from "../product";
import { rebuildStockStatements } from "../sync/sql";
import { TransactionLive } from "../transaction/live";
import { TransactionService } from "../transaction";
import { RecordLive } from "./live";
import { RecordService } from ".";

/**
 * Deleting a record tombstones the journal rows it wrote.
 *
 * `product_events` is append-only on the wire, so erasing the rows — which is what
 * this code used to do — erases nothing on the server: the next product sync hands
 * them back and the dead record's stock returns with them. `stocks` is a fold of
 * the journal (§8.7), so the reversal has to be a tombstone the fold understands,
 * not a local delete.
 *
 * Run with:  bun test src/services/record/void.test.ts
 */
function setup() {
  const { db, layer } = makeTestDatabase();
  const base = Layer.mergeAll(layer, activityOver(layer));
  const productLayer = ProductLive.pipe(Layer.provide(base));
  const recordLayer = RecordLive.pipe(Layer.provide(Layer.mergeAll(base, productLayer)));
  const transactionLayer = TransactionLive.pipe(
    Layer.provide(layer),
    Layer.provide(recordLayer),
    Layer.provide(ImageLive.pipe(Layer.provide(layer))),
  );

  // The lot is journalled from the start, like a real device: `stocks` is only
  // ever the fold of `product_events`, and an opening the journal does not carry
  // would make the two disagree for reasons this test is not about.
  db.exec(`
    INSERT INTO methods (method_id, method_internal_name, method_kind, method_updated_at)
      VALUES ('cash', 'Tunai', 'cash', 1);
    INSERT INTO products (product_id, product_name, product_note, product_updated_at)
      VALUES ('p1', 'Kopi', '', 1);
    INSERT INTO listings (
      listing_id, product_id, listing_name, listing_price, listing_unit,
      listing_kind, listing_updated_at
    ) VALUES ('l1', 'p1', 'Kopi', 10000, 1, 'retail', 1);
    INSERT INTO stocks (
      stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
    ) VALUES ('s1', 'p1', 10, 1000, 1, 1);
    INSERT INTO product_events (
      product_event_id, product_event_created_at, product_event_sync_at,
      product_event_value, product_event_capital, product_id, stock_id, record_id,
      product_event_note
    ) VALUES ('open', 1, 1, 10, 1000, 'p1', 's1', NULL, '');
  `);

  return { db, productLayer, recordLayer, transactionLayer };
}

type Layers = ReturnType<typeof setup>;

/** Ring up one sale of `qty` pcs and commit it, tendering exactly its total. */
function sell(layers: Layers, qty: number): Promise<string> {
  const price = 10_000;
  return Effect.runPromise(
    Effect.gen(function* () {
      const tx = yield* TransactionService;
      const id = yield* tx.add.new("incoming");
      yield* tx.listings.set(id, [
        {
          id: "line-1",
          listingId: "l1",
          name: "Kopi",
          code: "",
          unit: 1,
          price,
          qty,
          discounts: recalcDiscounts(price, qty, []),
        },
      ]);
      yield* tx.methods.set(id, [{ id: "m1", methodId: "cash", value: price * qty }]);
      yield* tx.set.fix(id, 0);
      yield* tx.set.rounding(id, 0);
      const recordId = yield* tx.submit(id, { cashier: "Kasir" });
      yield* tx.delete.byId(id);
      return recordId;
    }).pipe(Effect.provide(layers.transactionLayer)),
  );
}

function remove(layers: Layers, id: string) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const record = yield* RecordService;
      yield* record.delete.byId(id);
    }).pipe(Effect.provide(layers.recordLayer)),
  );
}

function history(layers: Layers, productId: string) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const product = yield* ProductService;
      return yield* product.stock.history(productId, { limit: 50 });
    }).pipe(Effect.provide(layers.productLayer)),
  );
}

type EventRow = {
  product_event_id: string;
  product_event_value: number;
  product_event_capital: number;
  record_id: string | null;
  product_event_deleted_at: number | null;
  product_event_sync_at: number | null;
};

function events(db: Layers["db"]): EventRow[] {
  return db
    .query(
      `SELECT product_event_id, product_event_value, product_event_capital, record_id,
              product_event_deleted_at, product_event_sync_at
         FROM product_events ORDER BY product_event_created_at, product_event_id`,
    )
    .all() as EventRow[];
}

type LotRow = { stock_id: string; stock_value: number; stock_capital: number };

function lot(db: Layers["db"]): LotRow[] {
  return db.query("SELECT stock_id, stock_value, stock_capital FROM stocks").all() as LotRow[];
}

/** Folds the journal into `stocks`, the way a sync pull would. */
function fold(db: Layers["db"]): void {
  for (const statement of rebuildStockStatements(["p1"])) {
    db.query(statement.sql).run(...(statement.bindings ?? []));
  }
}

describe("deleting a record", () => {
  test("tombstones the journal rows instead of erasing them", async () => {
    const layers = setup();
    const id = await sell(layers, 4);

    // The sale took 4 pcs out of the opening 10.
    expect(lot(layers.db)).toEqual([{ stock_id: "s1", stock_value: 6, stock_capital: 1000 }]);

    await remove(layers, id);

    const rows = events(layers.db);
    // The original is still there — the server has it, so it can never be deleted
    // here — and it carries a tombstone that is owed to the server.
    expect(rows).toHaveLength(2);
    const sale = rows.find((row) => row.record_id === id)!;
    expect(sale.product_event_deleted_at).not.toBeNull();
    expect(sale.product_event_sync_at).toBeNull();
    // The row itself is untouched: the tombstone is the only edit an event has.
    expect(sale.product_event_value).toBe(-4);
    expect(sale.product_event_capital).toBe(1000);

    // The cached lot agrees with the journal it is a projection of.
    expect(lot(layers.db)).toEqual([{ stock_id: "s1", stock_value: 10, stock_capital: 1000 }]);
    fold(layers.db);
    expect(lot(layers.db)).toEqual([{ stock_id: "s1", stock_value: 10, stock_capital: 1000 }]);
  });

  test("hides the voided movement from the product page", async () => {
    const layers = setup();
    const id = await sell(layers, 4);
    expect((await history(layers, "p1")).map((event) => event.id)).toContain(
      events(layers.db).find((row) => row.record_id === id)!.product_event_id,
    );

    await remove(layers, id);

    // The journal still holds the row; the page reads the movement as history.
    expect((await history(layers, "p1")).map((event) => event.id)).toEqual(["open"]);
  });

  test("a tombstone pulled from another till is not subtracted twice", async () => {
    const layers = setup();
    const id = await sell(layers, 4);
    const sale = events(layers.db).find((row) => row.record_id === id)!;

    // Another device deleted the same record first: its tombstone arrived (the
    // record's own tombstone has not, so this device still considers it live) and
    // the fold it triggered has already put the lot back.
    layers.db
      .query(
        "UPDATE product_events SET product_event_deleted_at = 2, product_event_sync_at = 99 WHERE product_event_id = ?",
      )
      .run(sale.product_event_id);
    fold(layers.db);
    expect(lot(layers.db)).toEqual([{ stock_id: "s1", stock_value: 10, stock_capital: 1000 }]);

    await remove(layers, id);

    // Nothing moved: the delete found no live movement to strike out.
    expect(events(layers.db)).toHaveLength(2);
    expect(lot(layers.db)).toEqual([{ stock_id: "s1", stock_value: 10, stock_capital: 1000 }]);
  });
});
