import { describe, expect, test } from "bun:test";
import { Context, Effect, Either, Layer, Stream } from "effect";
import { DatabaseService, DbError, type Binding, type Statement } from "../db";
import { makeTestDatabase } from "../db/test-support";
import { activityOver } from "../activity/test-support";
import { ProductLive } from "../product/live";
import { RecordLive } from "../record/live";
import { TransactionService } from ".";
import { DUAL_FLAG } from "~/lib/constants";
import { ImageLive } from "../image/live";
import { TransactionLive } from "./live";

/**
 * The real schema on `bun:sqlite`, with a hook that fails the next `transaction`
 * call so a cart write can be made to fail exactly once.
 */
function setup() {
  const { db, layer: dbLayer } = makeTestDatabase();
  const state = { failures: 0, execFailures: 0, written: [] as Statement[][] };

  const flaky = Layer.effect(
    DatabaseService,
    Effect.gen(function* () {
      const real = yield* DatabaseService;
      return {
        ...real,
        execute: (query: string, bindings: Binding[] = []) => {
          if (state.execFailures > 0) {
            state.execFailures -= 1;
            return Effect.fail(new DbError({ message: "disk penuh", detail: "SQLITE_FULL" }));
          }
          return real.execute(query, bindings);
        },
        transaction: (statements: Statement[]) => {
          if (state.failures > 0) {
            state.failures -= 1;
            return Effect.fail(new DbError({ message: "disk penuh", detail: "SQLITE_FULL" }));
          }
          state.written.push(statements);
          return real.transaction(statements);
        },
      };
    }),
  ).pipe(Layer.provide(dbLayer));

  const serviceBase = Layer.mergeAll(flaky, activityOver(flaky));
  const productLayer = ProductLive.pipe(Layer.provide(serviceBase));
  const recordLayer = RecordLive.pipe(
    Layer.provide(Layer.mergeAll(serviceBase, productLayer)),
  );
  const transactionLayer = TransactionLive.pipe(
    Layer.provide(flaky),
    Layer.provide(recordLayer),
    Layer.provide(ImageLive.pipe(Layer.provide(flaky))),
  );

  return { db, state, dbLayer, layer: transactionLayer };
}

function run<A>(
  layer: Layer.Layer<TransactionService>,
  program: (tx: Context.Tag.Service<typeof TransactionService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const tx = yield* TransactionService;
      return yield* program(tx);
    }).pipe(Effect.provide(layer)),
  );
}

/** `get.saveError` is a SubscriptionRef stream, so its head is the current value. */
function saveError(tx: Context.Tag.Service<typeof TransactionService>) {
  return Stream.runHead(tx.get.saveError).pipe(Effect.map((head) => head._tag === "Some" ? head.value : null));
}

const line = {
  id: "line-1",
  listingId: null,
  name: "Kopi",
  code: "",
  unit: 1,
  price: 1000,
  qty: 1,
  discounts: [],
};

describe("cart flush", () => {
  test("a failed write is reported instead of silently dropped", async () => {
    const { state, layer } = setup();

    const messages = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        const before = yield* saveError(tx);

        state.failures = 1;
        yield* tx.set.note(id, "catatan");
        yield* tx.flush();
        const failed = yield* saveError(tx);

        yield* tx.flush();
        const recovered = yield* saveError(tx);
        return { before, failed, recovered };
      }),
    );

    expect(messages.before).toBeNull();
    expect(messages.failed).toContain("Keranjang belum tersimpan");
    expect(messages.recovered).toBeNull();
  });

  test("an edit rewrites one row, not the whole cart", async () => {
    const { state, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [
          { ...line, id: "line-1" },
          { ...line, id: "line-2", name: "Teh" },
        ]);
        yield* tx.flush();

        // Two lines and a record were written in full the first time.
        const firstPass = state.written.at(-1) ?? [];
        expect(firstPass.length).toBeGreaterThan(1);

        // One cell edit on one line: one UPDATE, no full rewrite.
        yield* tx.listings.set(id, [
          { ...line, id: "line-1", qty: 3 },
          { ...line, id: "line-2", name: "Teh" },
        ]);
        yield* tx.flush();

        const secondPass = state.written.at(-1) ?? [];
        expect(secondPass).toHaveLength(1);
        expect(secondPass[0].sql).toContain("UPDATE tx_listings");
        expect(secondPass[0].bindings).toContain(3);
      }),
    );
  });

  test("a combo expands listings and Extras in one cart write", async () => {
    const { db, state, layer } = setup();
    db.query(
      `INSERT INTO products (product_id, product_name, product_note, product_updated_at, product_sync_at, product_deleted_at, product_flag)
       VALUES ('p1', 'Mangkok', '', 1, NULL, NULL, 0)`,
    ).run();
    db.query(
      `INSERT INTO listings (listing_id, product_id, listing_name, listing_price, listing_unit, listing_kind, listing_code, listing_updated_at, listing_sync_at, listing_deleted_at)
       VALUES ('l1', 'p1', 'Mangkok 1 pcs', 2500, 1, '', NULL, 1, NULL, NULL)`,
    ).run();
    db.query(
      `INSERT INTO extras (extra_id, extra_name, extra_value, extra_kind, extra_flag, extra_updated_at, extra_sync_at, extra_deleted_at)
       VALUES ('e1', 'Diskon combo', -1000, 'number', 0, 1, NULL, NULL)`,
    ).run();

    const draft = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.add.combo(id, {
          components: [
            {
              listingId: "l1",
              productId: "p1",
              name: "Mangkok 1 pcs",
              code: null,
              kind: "",
              unit: 1,
              price: 2500,
              cover: null,
              quantity: 2,
              discounts: [{ value: 10, kind: "percent" }],
            },
          ],
          extras: [{ name: "Diskon combo", kind: "number", value: -1000, flag: 0 }],
        });
        yield* tx.flush();
        return yield* tx.get.byId(id);
      }),
    );

    expect(state.written).toHaveLength(1);
    expect(state.written[0]?.some((statement) => statement.sql.includes("INSERT INTO tx_listings"))).toBe(true);
    expect(state.written[0]?.some((statement) => statement.sql.includes("INSERT INTO tx_extras"))).toBe(true);
    expect(draft.listings.map((line) => [line.name, line.qty])).toEqual([["Mangkok 1 pcs", 2]]);
    expect(
      draft.listings[0]?.discounts
        .filter((discount) => discount.value !== 0)
        .map((discount) => [discount.kind, discount.value, discount.eff]),
    ).toEqual([["percent", 10, 500]]);
    // The cart editor keeps its blank trailing row.
    expect(draft.listings[0]?.discounts.at(-1)?.value).toBe(0);
    expect(draft.extras.map((extra) => [extra.name, extra.value])).toEqual([["Diskon combo", -1000]]);
  });

  test("a combo also expands into a purchase cart", async () => {
    const { db, layer } = setup();
    db.query(
      `INSERT INTO products (product_id, product_name, product_note, product_updated_at, product_sync_at, product_deleted_at, product_flag)
       VALUES ('p1', 'Mangkok', '', 1, NULL, NULL, 0)`,
    ).run();
    db.query(
      `INSERT INTO listings (listing_id, product_id, listing_name, listing_price, listing_unit, listing_kind, listing_code, listing_updated_at, listing_sync_at, listing_deleted_at)
       VALUES ('l1', 'p1', 'Mangkok 1 pcs', 2500, 1, '', NULL, 1, NULL, NULL)`,
    ).run();

    const draft = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("outcoming");
        yield* tx.add.combo(id, {
          components: [
            {
              listingId: "l1",
              productId: "p1",
              name: "Mangkok 1 pcs",
              code: null,
              kind: "",
              unit: 1,
              price: 2500,
              cover: null,
              quantity: 3,
              discounts: [{ value: 10, kind: "percent" }],
            },
          ],
          extras: [],
        });
        yield* tx.flush();
        return yield* tx.get.byId(id);
      }),
    );

    expect(draft.mode).toBe("outcoming");
    expect(draft.listings.map((line) => [line.name, line.qty])).toEqual([["Mangkok 1 pcs", 3]]);
    expect(
      draft.listings[0]?.discounts
        .filter((discount) => discount.value !== 0)
        .map((discount) => [discount.kind, discount.value, discount.eff]),
    ).toEqual([["percent", 10, 750]]);
  });

  test("an extra's dual flag survives the write and the reload", async () => {
    const { db, dbLayer, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.extras.set(id, [
          { id: "extra-1", name: "Ongkir", kind: "number", value: 5000, flag: DUAL_FLAG },
          { id: "extra-2", name: "Plastik", kind: "number", value: 500, flag: 0 },
        ]);
        yield* tx.flush();
      }),
    );

    const written = db
      .query("SELECT tx_extra_name, tx_extra_flag FROM tx_extras ORDER BY tx_extra_order")
      .all() as { tx_extra_name: string; tx_extra_flag: number }[];
    expect(written).toEqual([
      { tx_extra_name: "Ongkir", tx_extra_flag: DUAL_FLAG },
      { tx_extra_name: "Plastik", tx_extra_flag: 0 },
    ]);

    // A second set of refs over the same database: the flag has to come back
    // through the hydrate query, not just sit in the row.
    const serviceBase = Layer.mergeAll(dbLayer, activityOver(dbLayer));
    const productLayer = ProductLive.pipe(Layer.provide(serviceBase));
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(serviceBase, productLayer)),
    );
    const second = TransactionLive.pipe(
      Layer.provide(dbLayer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(dbLayer))),
    );
    const drafts = await run(second, (tx) => tx.get.drafts("incoming"));

    expect(drafts[0]?.extras.map((extra) => [extra.name, extra.flag])).toEqual([
      ["Ongkir", DUAL_FLAG],
      ["Plastik", 0],
    ]);
  });

  /**
   * The grid is draggable, and the order a cashier dragged it into is the order
   * the cart has to come back in. The draft tables keep no position column — a
   * child's place is the order its row went in — so a reorder used to write
   * nothing at all: the flush diffed by id, found every row unchanged, and the
   * cart reloaded in its old order.
   */
  test("a dragged order is written, and comes back after a reload", async () => {
    const { db, dbLayer, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [
          { ...line, id: "line-1", name: "Kopi" },
          { ...line, id: "line-2", name: "Teh" },
          { ...line, id: "line-3", name: "Gula" },
        ]);
        yield* tx.flush();

        // The drag: same three rows, only the order of the array changed.
        yield* tx.listings.set(id, [
          { ...line, id: "line-3", name: "Gula" },
          { ...line, id: "line-1", name: "Kopi" },
          { ...line, id: "line-2", name: "Teh" },
        ]);
        yield* tx.flush();
      }),
    );

    const serviceBase = Layer.mergeAll(dbLayer, activityOver(dbLayer));
    const productLayer = ProductLive.pipe(Layer.provide(serviceBase));
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(serviceBase, productLayer)),
    );
    const second = TransactionLive.pipe(
      Layer.provide(dbLayer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(dbLayer))),
    );
    const drafts = await run(second, (tx) => tx.get.drafts("incoming"));

    expect(drafts[0]?.listings.map((row) => row.name)).toEqual(["Gula", "Kopi", "Teh"]);
    // Every line is still there exactly once: the rewrite replaces, not appends.
    expect(db.query("SELECT COUNT(*) AS n FROM tx_listings").get()).toEqual({ n: 3 });
  });

  test("an extra dragged above another keeps its place too", async () => {
    const { dbLayer, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.extras.set(id, [
          { id: "extra-1", name: "Ongkir", kind: "number", value: 5000, flag: 0 },
          { id: "extra-2", name: "Plastik", kind: "number", value: 500, flag: 0 },
        ]);
        yield* tx.flush();

        yield* tx.extras.set(id, [
          { id: "extra-2", name: "Plastik", kind: "number", value: 500, flag: 0 },
          { id: "extra-1", name: "Ongkir", kind: "number", value: 5000, flag: 0 },
        ]);
        yield* tx.flush();
      }),
    );

    const serviceBase = Layer.mergeAll(dbLayer, activityOver(dbLayer));
    const productLayer = ProductLive.pipe(Layer.provide(serviceBase));
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(serviceBase, productLayer)),
    );
    const second = TransactionLive.pipe(
      Layer.provide(dbLayer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(dbLayer))),
    );
    const drafts = await run(second, (tx) => tx.get.drafts("incoming"));

    expect(drafts[0]?.extras.map((extra) => extra.name)).toEqual(["Plastik", "Ongkir"]);
  });

  test("a line typed in above the others stays above them", async () => {
    const { dbLayer, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [{ ...line, id: "line-1", name: "Kopi" }]);
        yield* tx.flush();

        // `+manual` inserts at the top of the grid.
        yield* tx.listings.set(id, [
          { ...line, id: "line-2", name: "Baru" },
          { ...line, id: "line-1", name: "Kopi" },
        ]);
        yield* tx.flush();
      }),
    );

    const serviceBase = Layer.mergeAll(dbLayer, activityOver(dbLayer));
    const productLayer = ProductLive.pipe(Layer.provide(serviceBase));
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(serviceBase, productLayer)),
    );
    const second = TransactionLive.pipe(
      Layer.provide(dbLayer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(dbLayer))),
    );
    const drafts = await run(second, (tx) => tx.get.drafts("incoming"));

    expect(drafts[0]?.listings.map((row) => row.name)).toEqual(["Baru", "Kopi"]);
  });

  test("the persisted cart survives a reload of the refs", async () => {
    const { db, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.set.note(id, "meja 4");
        yield* tx.flush();
      }),
    );

    const row = db.query("SELECT tx_record_note FROM tx_records").get() as {
      tx_record_note: string;
    };
    expect(row.tx_record_note).toBe("meja 4");
  });

  test("a failed tab delete leaves the cart and its row, and reports nothing as saved", async () => {
    const { db, state, layer } = setup();

    const result = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.flush();

        state.execFailures = 1;
        const failure = yield* Effect.either(tx.delete.byId(id));
        const drafts = yield* tx.get.drafts("incoming");
        return { failed: Either.isLeft(failure), drafts: drafts.length };
      }),
    );

    // The tab must not disappear from the screen before SQLite agrees, or a
    // "deleted" cart comes back on the next hydrate with the prices it was
    // parked with.
    expect(result.failed).toBe(true);
    expect(result.drafts).toBe(1);
    expect(db.query("SELECT COUNT(*) AS n FROM tx_records").get()).toEqual({ n: 1 });
  });

  test("a tab delete removes both the draft and its row", async () => {
    const { db, layer } = setup();

    const remaining = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.flush();
        yield* tx.delete.byId(id);
        return (yield* tx.get.drafts("incoming")).length;
      }),
    );

    expect(remaining).toBe(0);
    expect(db.query("SELECT COUNT(*) AS n FROM tx_records").get()).toEqual({ n: 0 });
  });

  // The guarantee the window-close handler in
  // `layouts/authenticated/use-flush-on-exit.ts` relies on: an edit that is
  // still sitting on the debounce timer is written by `flush()`, immediately,
  // and is not written a second time when the timer would have fired.
  test("an edit still on the debounce is written by flush() without waiting it out", async () => {
    const { db, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.flush();

        yield* tx.set.note(id, "meja 4");
        const pending = db.query("SELECT tx_record_note FROM tx_records").get() as {
          tx_record_note: string;
        };
        expect(pending.tx_record_note).toBe("");

        // What closing the window does.
        yield* tx.flush();
        const flushed = db.query("SELECT tx_record_note FROM tx_records").get() as {
          tx_record_note: string;
        };
        expect(flushed.tx_record_note).toBe("meja 4");
      }),
    );

    // Past the debounce window: the cleared timer must not write again.
    await new Promise((resolve) => setTimeout(resolve, 200));
    const row = db.query("SELECT tx_record_note FROM tx_records").get() as {
      tx_record_note: string;
    };
    expect(row.tx_record_note).toBe("meja 4");
  });

  test("a clean flush clears an earlier failure, so it cannot hold the window shut", async () => {
    const { layer } = setup();

    // `reportError` is how a dropped UI fiber reports (a failed tab delete, a grid
    // hand-off). Nothing about it is pending on disk, so a flush that finds
    // nothing to write has to answer "all saved" — otherwise the channel keeps the
    // message for the rest of the session and `useFlushOnExit` reads it as this
    // close having failed, which is an app that can never be closed.
    const result = await run(layer, (tx) =>
      Effect.gen(function* () {
        yield* tx.add.new("incoming");
        yield* tx.flush();
        yield* tx.reportError("Keranjang gagal dihapus: disk penuh");
        const reported = yield* saveError(tx);
        yield* tx.flush();
        return { reported, afterCleanFlush: yield* saveError(tx) };
      }),
    );

    expect(result.reported).toContain("Keranjang gagal dihapus");
    expect(result.afterCleanFlush).toBeNull();
  });

  test("a write that fails leaves its message for the close to hold on", async () => {
    const { state, layer } = setup();

    const message = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.flush();
        state.failures = 1;
        yield* tx.set.note(id, "meja 4");
        yield* tx.flush();
        return yield* saveError(tx);
      }),
    );

    // Still unsaved, so still reported: the close must keep holding here.
    expect(message).toContain("Keranjang belum tersimpan");
  });

  test("a reported failure reaches the same channel <SaveError> renders", async () => {
    const { layer } = setup();

    const message = await run(layer, (tx) =>
      Effect.gen(function* () {
        yield* tx.reportError("Keranjang gagal dihapus: disk penuh");
        return yield* saveError(tx);
      }),
    );

    expect(message).toContain("Keranjang gagal dihapus");
  });
});

describe("cart listing snapshots", () => {
  test("a line's kind is persisted with the draft", async () => {
    const { db, layer } = setup();

    const row = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [{ ...line, kind: "grosir" }]);
        yield* tx.flush();
        return db
          .query("SELECT tx_listing_kind FROM tx_listings WHERE tx_record_id = ?")
          .get(id);
      }),
    );

    expect(row).toEqual({ tx_listing_kind: "grosir" });
  });

  test("an unlabelled line stores an empty kind, not a made-up one", async () => {
    const { db, layer } = setup();

    const row = await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [{ ...line, kind: "" }]);
        yield* tx.flush();
        return db
          .query("SELECT tx_listing_kind FROM tx_listings WHERE tx_record_id = ?")
          .get(id);
      }),
    );

    expect(row).toEqual({ tx_listing_kind: "" });
  });
});

describe("cart payment time", () => {
  const PICKED = 1_700_000_000_000;

  test("a picked time is written to the draft, and cleared back to NULL", async () => {
    const { db, layer } = setup();

    await run(layer, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.set.paidAt(id, PICKED);
        yield* tx.flush();
      }),
    );

    expect(db.query("SELECT tx_record_paid_at FROM tx_records").get()).toEqual({
      tx_record_paid_at: PICKED,
    });

    // Each `run` builds its own layer, so hydrate first: the setters write into
    // the loaded drafts, and a fresh instance has none until it reads.
    await run(layer, (tx) =>
      Effect.gen(function* () {
        const [draft] = yield* tx.get.drafts("incoming");
        if (draft === undefined) return;
        yield* tx.set.paidAt(draft.id, null);
        yield* tx.flush();
      }),
    );

    // "saat ini" is NULL, never the clock frozen at the moment of the edit.
    expect(db.query("SELECT tx_record_paid_at FROM tx_records").get()).toEqual({
      tx_record_paid_at: null,
    });
  });

  test("the pick survives a reload of the cart", async () => {
    const { dbLayer } = setup();
    const serviceBase = Layer.mergeAll(dbLayer, activityOver(dbLayer));
    const productLayer = ProductLive.pipe(Layer.provide(serviceBase));
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(serviceBase, productLayer)),
    );

    const first = TransactionLive.pipe(
      Layer.provide(dbLayer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(dbLayer))),
    );
    await run(first, (tx) =>
      Effect.gen(function* () {
        const id = yield* tx.add.new("incoming");
        yield* tx.set.paidAt(id, PICKED);
        yield* tx.flush();
      }),
    );

    // A fresh layer means a fresh hydrate, which is the app restarting.
    const second = TransactionLive.pipe(
      Layer.provide(dbLayer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(dbLayer))),
    );
    const drafts = await run(second, (tx) => tx.get.drafts("incoming"));

    expect(drafts[0]?.paidAt).toBe(PICKED);
  });
});
