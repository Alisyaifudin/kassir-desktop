import { describe, expect, spyOn, test } from "bun:test";
import { Context, Effect, Layer } from "effect";
import { DatabaseService, type Binding } from "../db";
import { makeTestDatabase } from "../db/test-support";
import { activityOver } from "../activity/test-support";
import { isPublished, PRODUCT_FLAG_UNPUBLISHED, ProductService } from ".";
import { ActivityService } from "../activity";
import { ProductLive } from "./live";

function setup() {
  const { db, layer } = makeTestDatabase();
  const base = Layer.mergeAll(layer, activityOver(layer));
  return { db, base, layer: ProductLive.pipe(Layer.provide(base)) };
}

function run<A>(
  layer: Layer.Layer<ProductService>,
  program: (product: Context.Tag.Service<typeof ProductService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const product = yield* ProductService;
      return yield* program(product);
    }).pipe(Effect.provide(layer)),
  );
}

function input(name: string) {
  return {
    name,
    note: "",
    listings: [
      { name, price: 1000, unit: 1, kind: "retail", code: name },
    ],
    stocks: [{ value: 5, capital: 500 }],
    properties: [],
  };
}

describe("product catalogue identity", () => {
  test("a rename leaves every other product's object identity intact", async () => {
    const { layer } = setup();

    const result = await run(layer, (product) =>
      Effect.gen(function* () {
        const kopi = yield* product.add(input("Kopi"));
        yield* product.add(input("Teh"));
        const before = yield* product.get.all();

        yield* product.set.info(kopi, { name: "Kopi Susu", note: "" });
        const after = yield* product.get.all();

        const other = (items: typeof before) => items.find((item) => item.name === "Teh");
        return {
          otherIsSameObject: other(before) === other(after),
          editedIsNewObject:
            before.find((item) => item.name === "Kopi") !==
            after.find((item) => item.name === "Kopi Susu"),
          editedName: after.find((item) => item.name === "Kopi Susu")?.name,
        };
      }),
    );

    // The untouched row is the *same object*, so memoised lists skip it.
    expect(result.otherIsSameObject).toBe(true);
    expect(result.editedIsNewObject).toBe(true);
    expect(result.editedName).toBe("Kopi Susu");
  });

  test("the projection keeps the average capital and the highest lot's", async () => {
    const { layer } = setup();

    // Two lots, so the average and the most expensive lot are different numbers:
    // 10 pcs at 500 and 2 pcs at 900 → average 566.67, highest 900. The card reads
    // the highest (what a piece ever cost), the table reads the average.
    const product = await run(layer, (service) =>
      Effect.gen(function* () {
        yield* service.add({
          ...input("Kopi"),
          stocks: [
            { value: 10, capital: 500 },
            { value: 2, capital: 900 },
          ],
        });
        const [added] = yield* service.get.all();
        return added;
      }),
    );

    expect(product?.stock).toBe(12);
    expect(product?.capital).toBeCloseTo((10 * 500 + 2 * 900) / 12, 5);
    expect(product?.maxCapital).toBe(900);
  });

  test("a sold-out lot does not out-rank the lot the goods came from", async () => {
    const { layer } = setup();

    // 900 is a past purchase: that lot is empty. The goods in stock cost 500.
    const product = await run(layer, (service) =>
      Effect.gen(function* () {
        yield* service.add({
          ...input("Kopi"),
          stocks: [
            { value: 10, capital: 500 },
            { value: 0, capital: 900 },
          ],
        });
        const [added] = yield* service.get.all();
        return added;
      }),
    );

    expect(product?.stock).toBe(10);
    expect(product?.maxCapital).toBe(500);
  });

  test("when every lot is empty, the highest of them is still the answer", async () => {
    const { layer } = setup();

    const product = await run(layer, (service) =>
      Effect.gen(function* () {
        yield* service.add({
          ...input("Kopi"),
          stocks: [
            { value: 0, capital: 500 },
            { value: 0, capital: 900 },
          ],
        });
        const [added] = yield* service.get.all();
        return added;
      }),
    );

    expect(product?.stock).toBe(0);
    expect(product?.capital).toBe(0);
    expect(product?.maxCapital).toBe(900);
  });

  test("a lot adjusted below zero is skipped, like a sold-out one", async () => {
    const { layer } = setup();

    // A shortage lot: stock counted out that was never received. Its capital is
    // not what the goods on the shelf cost either, so only the stocked lot speaks.
    const result = await run(layer, (service) =>
      Effect.gen(function* () {
        const id = yield* service.add({
          ...input("Kopi"),
          stocks: [
            { value: 10, capital: 500 },
            { value: 4, capital: 900 },
          ],
        });
        const full = yield* service.get.byId(id);
        const shortage = full.stocks.find((lot) => lot.capital === 900);
        if (shortage === undefined) throw new Error("no lot");
        yield* service.stock.adjust(id, shortage.id, { value: -3, capital: 900 });
        const [after] = yield* service.get.all();
        return after;
      }),
    );

    expect(result?.stock).toBe(7);
    expect(result?.maxCapital).toBe(500);
  });

  test("a refresh that finds nothing new does not re-emit", async () => {
    const { layer } = setup();

    const same = await run(layer, (product) =>
      Effect.gen(function* () {
        yield* product.add(input("Kopi"));
        const before = yield* product.get.all();
        yield* product.refresh();
        const after = yield* product.get.all();
        return after === before;
      }),
    );

    expect(same).toBe(true);
  });

  // The identity check must survive two writes landing inside the same
  // millisecond: `Date.now()` is the writers' only clock, and a same-tick
  // "read back, compare timestamps" used to report the old row as unchanged,
  // so the ref never emitted and the POS kept the old price and stock.
  test("a price edit inside one millisecond is not mistaken for no change", async () => {
    const { layer } = setup();
    const now = Date.now();
    const clock = spyOn(Date, "now").mockReturnValue(now);

    try {
      const result = await run(layer, (product) =>
        Effect.gen(function* () {
          const id = yield* product.add(input("Kopi"));
          const [before] = yield* product.get.all();
          yield* product.set.listing.update(id, before.listings[0].id, {
            name: "Kopi",
            price: 2500,
            unit: 1,
            kind: "retail",
            code: "Kopi",
          });
          const [after] = yield* product.get.all();
          return { price: after.listings[0].price, replaced: after !== before };
        }),
      );

      expect(result.price).toBe(2500);
      expect(result.replaced).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });

  test("a stock movement inside one millisecond is not mistaken for no change", async () => {
    const { layer } = setup();
    const now = Date.now();
    const clock = spyOn(Date, "now").mockReturnValue(now);

    try {
      const result = await run(layer, (product) =>
        Effect.gen(function* () {
          const id = yield* product.add(input("Kopi"));
          expect((yield* product.get.byId(id)).stock).toBe(5);
          yield* product.stock.receive(id, { value: 3, capital: 700 });
          return (yield* product.get.byId(id)).stock;
        }),
      );

      expect(result).toBe(8);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("product.add value boundary", () => {
  test("a negative price is refused and nothing is written", async () => {
    const { layer } = setup();

    const result = await run(layer, (product) =>
      Effect.gen(function* () {
        const invalid = {
          ...input("Kopi"),
          listings: [{ ...input("Kopi").listings[0], price: -1000 }],
        };
        const outcome = yield* Effect.either(product.add(invalid));
        const all = yield* product.get.all();
        return { outcome, count: all.length };
      }),
    );

    expect(result.outcome._tag).toBe("Left");
    expect(result.count).toBe(0);
  });

  test("a negative stock capital is refused", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.either(product.add({ ...input("Kopi"), stocks: [{ value: 5, capital: -500 }] })),
    );

    expect(outcome._tag).toBe("Left");
  });
});

describe("product writes read narrowly", () => {
  /**
   * A shop's catalogue is thousands of rows and six tables wide. Re-reading all
   * of it after renaming one product is the read cost iteration 1 filed; the
   * bounded `loadMany` path already existed for record commits and is what the
   * edit paths must use too.
   *
   * The whole flow runs inside one program: each `run` builds a fresh
   * `ProductLive`, and a fresh service has to read the catalogue once anyway.
   */
  function recordingSetup() {
    const { db, layer } = makeTestDatabase();
    const reads: string[] = [];
    const recording = Layer.effect(
      DatabaseService,
      Effect.map(DatabaseService, (service) => ({
        ...service,
        selectMany: <T>(query: string, bindings?: Binding[]) => {
          reads.push(query);
          return service.selectMany<T>(query, bindings);
        },
      })),
    ).pipe(Layer.provide(layer));
    return {
      db,
      reads,
      layer: ProductLive.pipe(Layer.provide(Layer.mergeAll(recording, activityOver(recording)))),
    };
  }

  test("a product edit re-reads only that product", async () => {
    const { reads, layer } = recordingSetup();
    const queries = await run(layer, (product) =>
      Effect.gen(function* () {
        const kopi = yield* product.add(input("Kopi"));
        yield* product.add(input("Teh"));
        yield* product.add(input("Gula"));
        reads.length = 0;
        yield* product.set.info(kopi, { name: "Kopi Susu", note: "" });
        return [...reads];
      }),
    );

    // One SELECT per table of the aggregate: products, listings, properties,
    // product_names, images, stocks, product_category.
    expect(queries).toHaveLength(7);
    for (const query of queries) expect(query).toContain("product_id IN");
  });

  test("deleting a product drops it without re-reading the catalogue", async () => {
    const { reads, layer } = recordingSetup();
    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const kopi = yield* product.add(input("Kopi"));
        yield* product.add(input("Teh"));
        reads.length = 0;
        yield* product.delete(kopi);
        const names = yield* Effect.map(product.get.all(), (items) =>
          items.map((item) => item.name),
        );
        return { queries: [...reads], names };
      }),
    );

    // The gallery is read once, before the tombstones go in: `refs.sql` stops
    // counting a tombstone, so a name has to be known while the row still carries
    // it or the file it names is never freed. It is still a single-product read,
    // which is the invariant this test is about.
    const gallery = outcome.queries.filter((query) => query.includes("product_id = $1"));
    expect(gallery).toHaveLength(1);
    expect(gallery[0]).toContain("FROM images");
    for (const query of outcome.queries.filter((q) => q !== gallery[0])) {
      expect(query).toContain("product_id IN");
    }
    expect(outcome.names).toEqual(["Teh"]);
  });

  test("a stock adjustment re-reads only that product", async () => {
    const { reads, layer } = recordingSetup();
    const queries = await run(layer, (product) =>
      Effect.gen(function* () {
        const kopi = yield* product.add(input("Kopi"));
        yield* product.add(input("Teh"));
        reads.length = 0;
        yield* product.stock.receive(kopi, { value: 2, capital: 200 });
        return [...reads];
      }),
    );

    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) expect(query).toContain("product_id IN");
  });
});

describe("stock recalculation", () => {
  test("folds the cached lots back from the journal and reports the drift", async () => {
    const { db, layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        const lot = (yield* product.get.byId(id)).stocks[0];
        if (lot === undefined) throw new Error("no lot");
        // Simulate a cache that drifted while the journal stayed correct.
        db.query(
          "UPDATE stocks SET stock_value = 99, stock_capital = 1234 WHERE stock_id = ?",
        ).run(lot.id);
        yield* product.refresh();
        const drifted = yield* product.get.byId(id);
        const first = yield* product.stock.recalculate(id);
        const repaired = yield* product.get.byId(id);
        const second = yield* product.stock.recalculate(id);
        return { drifted, first, repaired, second };
      }),
    );

    expect(outcome.drifted.stock).toBe(99);
    expect(outcome.drifted.stocks[0]?.capital).toBe(1234);
    expect(outcome.first.changed).toBe(1);
    expect(outcome.first.stocks[0]?.value).toBe(5);
    expect(outcome.first.stocks[0]?.capital).toBe(500);
    expect(outcome.repaired.stock).toBe(5);
    expect(outcome.repaired.stocks[0]?.capital).toBe(500);
    expect(outcome.second.changed).toBe(0);
    expect(outcome.second.stocks[0]?.value).toBe(5);
  });

  test("a product with no journal events is left alone", async () => {
    const { db, layer } = setup();
    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        const lot = (yield* product.get.byId(id)).stocks[0];
        if (lot === undefined) throw new Error("no lot");
        // A pre-journal lot has no product_events rows; corrupting its cached
        // values is not something the journal can speak about.
        db.query("DELETE FROM product_events WHERE stock_id = ?").run(lot.id);
        db.query("UPDATE stocks SET stock_value = 9 WHERE stock_id = ?").run(lot.id);
        yield* product.refresh();
        const report = yield* product.stock.recalculate(id);
        const after = yield* product.get.byId(id);
        return { report, after };
      }),
    );

    expect(outcome.report.changed).toBe(0);
    expect(outcome.after.stocks[0]?.value).toBe(9);
  });
});


describe("stock soft deletion", () => {
  test("soft-deletes a zero lot when another lot remains", async () => {
    const { db, layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({
          ...input("Kopi"),
          stocks: [
            { value: 5, capital: 500 },
            { value: 0, capital: 700 },
          ],
        });
        const before = yield* product.get.byId(id);
        const zero = before.stocks.find((lot) => lot.value === 0);
        const positive = before.stocks.find((lot) => lot.value > 0);
        if (zero === undefined || positive === undefined) throw new Error("lots missing");

        const refused = yield* Effect.either(product.stock.remove(id, positive.id));
        yield* product.stock.remove(id, zero.id);
        const after = yield* product.get.byId(id);
        const row = db
          .query("SELECT stock_value, stock_deleted_at FROM stocks WHERE stock_id = ?")
          .get(zero.id) as { stock_value: number; stock_deleted_at: number | null };

        return { refused, after, row, positiveId: positive.id };
      }),
    );

    expect(outcome.refused._tag).toBe("Left");
    expect(outcome.after.stocks.map((lot) => lot.id)).toEqual([outcome.positiveId]);
    expect(outcome.after.stock).toBe(5);
    expect(outcome.row.stock_value).toBe(0);
    expect(outcome.row.stock_deleted_at).not.toBeNull();
  });

  test("refuses to remove the product's only lot", async () => {
    const { db, layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({
          ...input("Kopi"),
          stocks: [{ value: 0, capital: 500 }],
        });
        const lot = (yield* product.get.byId(id)).stocks[0];
        if (lot === undefined) throw new Error("lot missing");
        const refused = yield* Effect.either(product.stock.remove(id, lot.id));
        const after = yield* product.get.byId(id);
        const row = db
          .query("SELECT stock_deleted_at FROM stocks WHERE stock_id = ?")
          .get(lot.id) as { stock_deleted_at: number | null };
        return { refused, after, row };
      }),
    );

    expect(outcome.refused._tag).toBe("Left");
    expect(outcome.after.stocks).toHaveLength(1);
    expect(outcome.row.stock_deleted_at).toBeNull();
  });

  test("a recalculation does not resurrect a soft-deleted lot", async () => {
    const { db, layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({
          ...input("Kopi"),
          stocks: [
            { value: 5, capital: 500 },
            { value: 0, capital: 700 },
          ],
        });
        const before = yield* product.get.byId(id);
        const zero = before.stocks.find((lot) => lot.value === 0);
        const positive = before.stocks.find((lot) => lot.value > 0);
        if (zero === undefined || positive === undefined) throw new Error("lots missing");

        yield* product.stock.remove(id, zero.id);
        const report = yield* product.stock.recalculate(id);
        const after = yield* product.get.byId(id);
        const row = db
          .query("SELECT stock_deleted_at FROM stocks WHERE stock_id = ?")
          .get(zero.id) as { stock_deleted_at: number | null };

        return { report, after, row, positiveId: positive.id };
      }),
    );

    expect(outcome.report.changed).toBe(0);
    expect(outcome.after.stocks.map((lot) => lot.id)).toEqual([outcome.positiveId]);
    expect(outcome.row.stock_deleted_at).not.toBeNull();
  });
});

describe("stock history paging", () => {
  const SAME_INSTANT = 1_700_000_000_000;

  function seed(
    db: ReturnType<typeof setup>["db"],
    productId: string,
    rows: { id: string; at: number; value: number }[],
  ) {
    const insert = db.prepare(
      `INSERT INTO product_events (
         product_event_id, product_event_created_at, product_event_value,
         product_event_capital, product_event_note, product_id
       ) VALUES (?, ?, ?, 100, '', ?)`,
    );
    for (const row of rows) insert.run(row.id, row.at, row.value, productId);
  }

  /** Page to the end the way `useHistory` does, and collect the ids seen. */
  function pageAll(
    layer: Layer.Layer<ProductService>,
    productId: string,
    limit: number,
    mode?: "in" | "out",
  ) {
    return run(layer, (product) =>
      Effect.gen(function* () {
        const ids: string[] = [];
        let cursor: { createdAt: number; id: string } | undefined;
        for (let guard = 0; guard < 100; guard++) {
          const page = yield* product.stock.history(productId, { before: cursor, mode, limit });
          ids.push(...page.map((event) => event.id));
          if (page.length < limit) break;
          const last = page[page.length - 1];
          cursor = { createdAt: last.createdAt, id: last.id };
        }
        return ids;
      }),
    );
  }

  /**
   * A commit stamps one event per lot with the same `now`, so a keyset on
   * `created_at` alone lost the rest of the group at a page boundary — in the
   * screen that is supposed to be the auditable record of stock.
   */
  test("a page boundary inside a same-instant group keeps every event", async () => {
    const { db, layer } = setup();
    const productId = await run(layer, (product) => product.add(input("Kopi")));

    const seeded = Array.from({ length: 25 }, (_, index) => ({
      id: `ev-${String(index).padStart(2, "0")}`,
      at: SAME_INSTANT,
      value: 1,
    }));
    seed(db, productId, seeded);

    const ids = await pageAll(layer, productId, 20);

    // The 25 seeded events plus the one `add` wrote for the opening lot.
    expect(ids).toHaveLength(26);
    expect(new Set(ids).size).toBe(26);
    for (const row of seeded) expect(ids).toContain(row.id);
  });

  test("the Masuk/Keluar filter applies to the whole history, not the loaded page", async () => {
    const { db, layer } = setup();
    const productId = await run(layer, (product) => product.add(input("Kopi")));

    // The matching rows are the *oldest*: a page of the newest 20 is all "out",
    // which is exactly what used to render "Belum ada pergerakan stok."
    seed(
      db,
      productId,
      Array.from({ length: 5 }, (_, index) => ({
        id: `in-${index}`,
        at: SAME_INSTANT,
        value: 1,
      })),
    );
    seed(
      db,
      productId,
      Array.from({ length: 25 }, (_, index) => ({
        id: `out-${String(index).padStart(2, "0")}`,
        at: SAME_INSTANT + 1000,
        value: -1,
      })),
    );

    const incoming = await pageAll(layer, productId, 20, "in");

    // The five old "in" rows (plus the opening lot `add` wrote), and none of the
    // 25 newer "out" rows — the old client-side filter would have returned none.
    expect(incoming.filter((id) => id.startsWith("in-")).sort()).toEqual([
      "in-0",
      "in-1",
      "in-2",
      "in-3",
      "in-4",
    ]);
    expect(incoming.some((id) => id.startsWith("out-"))).toBe(false);
  });
});

/**
 * The row a sale leaves behind names the price it went for, not the lot's cost:
 * `Modal` beside stock going out says what the goods cost us once, which is not
 * what that movement was worth. The link is `record_listings.product_event_id`
 * — the portion an event moved — so an event nobody points at (a manual
 * stock-out) has no price at all and must not invent one.
 */
describe("the price a stock movement was sold at", () => {
  const AT = 1_700_000_000_000;

  /** One sold event, linked to a record line at `price`. */
  function seedSale(
    db: ReturnType<typeof setup>["db"],
    productId: string,
    eventId: string,
    price: number,
  ) {
    const recordId = `rec-${eventId}`;
    db.query(
      `INSERT INTO records (
         record_id, record_created_at, record_paid_at, record_rounding, record_cashier,
         record_mode, record_pay, record_note, record_fix, record_customer_name,
         record_customer_phone, record_sub_total, record_total, record_updated_at
       ) VALUES (?, ?, ?, 0, 'kasir', 'incoming', ?, '', 0, '', '', ?, ?, ?)`,
    ).run(recordId, AT, AT, price, price, price, AT);
    db.query(
      `INSERT INTO product_events (
         product_event_id, product_event_created_at, product_event_value,
         product_event_capital, product_event_note, product_id, record_id
       ) VALUES (?, ?, -1, 500, '', ?, ?)`,
    ).run(eventId, AT, productId, recordId);
    db.query(
      `INSERT INTO record_listings (
         record_listing_id, record_listing_group_id, record_id, product_event_id,
         record_listing_name, record_listing_unit, record_listing_price,
         record_listing_qty, record_listing_capital, record_listing_total
       ) VALUES (?, ?, ?, ?, 'Kopi', 1, ?, 1, 500, ?)`,
    ).run(`rl-${eventId}`, `grp-${eventId}`, recordId, eventId, price, price);
    return recordId;
  }

  test("a movement that came from a record line carries that line's price", async () => {
    const { db, layer } = setup();
    const productId = await run(layer, (product) => product.add(input("Kopi")));
    const recordId = seedSale(db, productId, "sale", 1_500);

    const events = await run(layer, (product) => product.stock.history(productId, { limit: 20 }));
    const sale = events.find((event) => event.id === "sale");

    expect(sale?.price).toBe(1_500);
    // What it cost us is still on the event; the screen just stops printing it.
    expect(sale?.capital).toBe(500);
    expect(sale?.recordId).toBe(recordId);
  });

  test("a manual correction has no price — nothing points at the event", async () => {
    const { db, layer } = setup();
    const productId = await run(layer, (product) => product.add(input("Kopi")));
    db.query(
      `INSERT INTO product_events (
         product_event_id, product_event_created_at, product_event_value,
         product_event_capital, product_event_note, product_id
       ) VALUES ('manual', ?, -1, 500, 'Rusak', ?)`,
    ).run(AT, productId);

    const events = await run(layer, (product) => product.stock.history(productId, { limit: 20 }));
    const manual = events.find((event) => event.id === "manual");

    expect(manual?.price).toBeNull();
    expect(manual?.recordId).toBeNull();
    expect(manual?.note).toBe("Rusak");
  });
});

describe("publishing a product", () => {
  test("the flag is stored, readable and leaves the product in the catalogue", async () => {
    const { layer } = setup();

    const states = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        const published = yield* product.get.byId(id);

        yield* product.set.publish(id, false);
        const withdrawn = yield* product.get.byId(id);
        // The row is hidden from the till, not deleted from /products.
        const all = yield* product.get.all();

        yield* product.set.publish(id, true);
        const again = yield* product.get.byId(id);

        return { published, withdrawn, all, again };
      }),
    );

    expect(states.published.flag & PRODUCT_FLAG_UNPUBLISHED).toBe(0);
    expect(isPublished(states.published)).toBe(true);
    expect(states.withdrawn.flag & PRODUCT_FLAG_UNPUBLISHED).toBe(PRODUCT_FLAG_UNPUBLISHED);
    expect(isPublished(states.withdrawn)).toBe(false);
    expect(states.all.map((item) => item.name)).toEqual(["Kopi"]);
    expect(isPublished(states.again)).toBe(true);
  });

  /**
   * `product_flag` is a bitfield, so publishing must clear bit 0 and leave the
   * rest alone — otherwise the next meaning that claims a bit is wiped the
   * first time someone flips the switch.
   */
  test("publishing preserves the flag's other bits", async () => {
    const { db, layer } = setup();
    const id = await run(layer, (product) => product.add(input("Kopi")));

    // Bit 1 is a hypothetical future meaning, written raw so this test stays
    // valid once it exists.
    db.query("UPDATE products SET product_flag = 3 WHERE product_id = ?").run(id);

    const flag = await run(layer, (product) =>
      Effect.gen(function* () {
        yield* product.refresh();
        yield* product.set.publish(id, true);
        return (yield* product.get.byId(id)).flag;
      }),
    );

    expect(flag).toBe(2);
  });
});

describe("listing codes and kinds", () => {
  function withListing(overrides: Record<string, unknown>) {
    const base = input("Kopi");
    return { ...base, listings: [{ ...base.listings[0], ...overrides }] };
  }

  test("a code is unique across live listings, case-insensitively", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        yield* product.add(withListing({ name: "Kopi Kecil", code: "AbC" }));
        return yield* Effect.either(
          product.add(withListing({ name: "Kopi Besar", code: "abc" })),
        );
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") expect(outcome.left._tag).toBe("ProductDuplicateCode");
  });

  test("two listings without a code coexist", async () => {
    const { layer } = setup();

    const count = await run(layer, (product) =>
      Effect.gen(function* () {
        yield* product.add(withListing({ code: null }));
        yield* product.add(withListing({ name: "Kopi Dua", code: null }));
        return (yield* product.get.all()).length;
      }),
    );

    expect(count).toBe(2);
  });

  test("a soft-deleted listing frees its code for reuse", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(withListing({ code: "abc" }));
        const listingId = (yield* product.get.byId(id)).listings[0].id;
        yield* product.set.listing.remove(id, listingId);
        const next = yield* product.add(withListing({ name: "Kopi Baru", code: "ABC" }));
        return yield* product.get.byId(next);
      }),
    );

    expect(outcome.listings.map((listing) => listing.code)).toEqual(["ABC"]);
  });

  test("kind is free text and is stored as given", async () => {
    const { layer } = setup();

    const listing = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(withListing({ kind: "karton" }));
        return (yield* product.get.byId(id)).listings[0];
      }),
    );

    expect(listing.kind).toBe("karton");
  });

  test("an empty kind is allowed", async () => {
    const { db, layer } = setup();

    const id = await run(layer, (product) => product.add(withListing({ kind: "" })));

    const row = db.query("SELECT listing_kind FROM listings WHERE product_id = ?").get(id) as {
      listing_kind: string;
    };
    expect(row).toEqual({ listing_kind: "" });
  });
});

// ============================================================================
// Categories: the many-to-many link, written with the product it belongs to
// ============================================================================
//
// `product_category` is a row with an id of its own (migration-53), not a pair
// key, so "remove a category" is a soft delete and "add it back" is a new row.
// The service owns that shape: the form hands over the ids it wants and
// `set.categories` works out which rows to insert and which to tombstone.

describe("reading a product by one of its listings", () => {
  /**
   * The cart line names the listing it sells from. A sheet opened on a cart that
   * was copied back out of a saved record has nothing else to go on — the product
   * id is UI state the copy never stored — so the product is found through the
   * listing, when the operator opens the sheet.
   */
  test("finds the product a listing belongs to", async () => {
    const { layer } = setup();

    const found = await run(layer, (product) =>
      Effect.gen(function* () {
        yield* product.add(input("Teh"));
        const id = yield* product.add(input("Kopi"));
        const listingId = (yield* product.get.byId(id)).listings[0].id;
        return yield* product.get.byListing(listingId);
      }),
    );

    expect(found.name).toBe("Kopi");
    expect(found.listings).toHaveLength(1);
  });

  test("a listing nobody owns is not found", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        yield* product.add(input("Kopi"));
        return yield* Effect.either(product.get.byListing("nope"));
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") expect(outcome.left._tag).toBe("NotFound");
  });

  test("a removed listing takes its product with it", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        const listingId = (yield* product.get.byId(id)).listings[0].id;
        yield* product.set.listing.remove(id, listingId);
        return yield* Effect.either(product.get.byListing(listingId));
      }),
    );

    expect(outcome._tag).toBe("Left");
  });
});

describe("categories on a product", () => {
  function seedCategory(db: ReturnType<typeof makeTestDatabase>["db"], id: string, name: string) {
    db.query(
      `INSERT INTO categories (category_id, category_name, category_updated_at)
       VALUES (?, ?, 1)`,
    ).run(id, name);
  }

  test("add files the product under the categories it was given", async () => {
    const { db, layer } = setup();
    seedCategory(db, "c-minuman", "Minuman");
    seedCategory(db, "c-sabun", "Sabun");

    const ids = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({ ...input("Kopi"), categoryIds: ["c-minuman"] });
        const full = yield* product.get.byId(id);
        return full.categoryIds;
      }),
    );

    expect(ids).toEqual(["c-minuman"]);
  });

  test("set.categories makes the live links exactly the list it was given", async () => {
    const { db, layer } = setup();
    seedCategory(db, "c-minuman", "Minuman");
    seedCategory(db, "c-sabun", "Sabun");

    const ids = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({ ...input("Kopi"), categoryIds: ["c-minuman"] });
        yield* product.set.categories(id, ["c-minuman", "c-sabun"]);
        const added = (yield* product.get.byId(id)).categoryIds;
        yield* product.set.categories(id, ["c-sabun"]);
        const dropped = (yield* product.get.byId(id)).categoryIds;
        return { added, dropped };
      }),
    );

    expect(ids.added).toEqual(["c-minuman", "c-sabun"]);
    expect(ids.dropped).toEqual(["c-sabun"]);
  });

  test("a dropped link is a tombstone, not a deleted row", async () => {
    const { db, layer } = setup();
    seedCategory(db, "c-minuman", "Minuman");

    await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({ ...input("Kopi"), categoryIds: ["c-minuman"] });
        yield* product.set.categories(id, []);
      }),
    );

    const row = db
      .query(
        `SELECT product_category_deleted_at, product_category_sync_at
         FROM product_category WHERE product_id IN (SELECT product_id FROM products)`,
      )
      .get() as { product_category_deleted_at: number | null; product_category_sync_at: number | null };

    expect(row.product_category_deleted_at).not.toBeNull();
    // Dirty: the tombstone still owes the server a push.
    expect(row.product_category_sync_at).toBeNull();
  });

  test("a save that changes no category writes nothing", async () => {
    const { db, layer } = setup();
    seedCategory(db, "c-minuman", "Minuman");

    const clock = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({ ...input("Kopi"), categoryIds: ["c-minuman"] });
        const before = db
          .query(
            "SELECT product_category_updated_at FROM product_category WHERE category_id = ?",
          )
          .get("c-minuman") as { product_category_updated_at: number };
        yield* product.set.categories(id, ["c-minuman"]);
        const after = db
          .query(
            "SELECT product_category_updated_at FROM product_category WHERE category_id = ?",
          )
          .get("c-minuman") as { product_category_updated_at: number };
        return { before: before.product_category_updated_at, after: after.product_category_updated_at };
      }),
    );

    // Bumping the clock would put the row back in the push queue for nothing.
    expect(clock.after).toBe(clock.before);
  });

  test("deleting a product tombstones its category links", async () => {
    const { db, layer } = setup();
    seedCategory(db, "c-minuman", "Minuman");

    await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({ ...input("Kopi"), categoryIds: ["c-minuman"] });
        yield* product.delete(id);
      }),
    );

    const row = db
      .query("SELECT product_category_deleted_at FROM product_category WHERE category_id = ?")
      .get("c-minuman") as { product_category_deleted_at: number | null };
    expect(row.product_category_deleted_at).not.toBeNull();
  });
});

// ============================================================================
// Child keys: one live value per code, property key and alias
// ============================================================================
//
// Three rules `migration-43` held with partial unique indexes and `migration-56`
// moved here: the index turned a duplicate another device wrote while offline
// into a failed pull page (a group that could never move again), so the rule is
// asked by the service for the rows an operator creates on this device, and a
// duplicate that arrives through sync is stored instead of refused.

describe("child keys on one device", () => {
  test("listing.add refuses a code another live listing already holds", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        return yield* Effect.either(
          product.set.listing.add(id, {
            name: "Kopi Besar",
            price: 2_000,
            unit: 1,
            kind: "retail",
            code: "kopi",
          }),
        );
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") {
      expect((outcome.left as { _tag: string })._tag).toBe("ProductDuplicateCode");
    }
  });

  test("listing.update keeps the row's own code and refuses another's", async () => {
    const { layer } = setup();

    const codes = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        const listing = (yield* product.get.byId(id)).listings[0]!;
        // Its own code, different case: still its own row.
        yield* product.set.listing.update(id, listing.id, {
          name: listing.name,
          price: listing.price,
          unit: listing.unit,
          kind: listing.kind,
          code: "KOPI",
        });
        const made = yield* product.set.listing.add(id, {
          name: "Kopi Besar",
          price: 2_000,
          unit: 1,
          kind: "retail",
          code: "Lain",
        });
        const refused = yield* Effect.either(
          product.set.listing.update(id, made, {
            name: "Kopi Besar",
            price: 2_000,
            unit: 1,
            kind: "retail",
            code: "kopi",
          }),
        );
        return { own: (yield* product.get.byId(id)).listings.map((l) => l.code), refused };
      }),
    );

    expect(codes.own).toEqual(["KOPI", "Lain"]);
    expect(codes.refused._tag).toBe("Left");
  });

  test("property.add refuses a key the product already has", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add({
          ...input("Kopi"),
          properties: [{ key: "origin", value: "Aceh" }],
        });
        return yield* Effect.either(
          product.set.property.add(id, { key: "origin", value: "Java" }),
        );
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") {
      const message = (outcome.left as { message?: string }).message ?? "";
      expect(message).toContain("origin");
    }
  });

  test("productName.add refuses an alias the product already has", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const id = yield* product.add(input("Kopi"));
        yield* product.set.productName.add(id, { value: "Kopi Susu" });
        return yield* Effect.either(
          product.set.productName.add(id, { value: "Kopi Susu" }),
        );
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") {
      expect((outcome.left as { message?: string }).message).toContain("Kopi Susu");
    }
  });

  test("product.add refuses two listings that share one code in a single input", async () => {
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        const base = input("Kopi");
        return yield* Effect.either(
          product.add({
            ...base,
            listings: [base.listings[0]!, { ...base.listings[0]!, name: "Kopi Dua" }],
          }),
        );
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") {
      expect((outcome.left as { message?: string }).message).toContain("dipakai dua kali");
    }
  });

  test("product.add refuses two properties that share one key in a single input", async () => {
    // The form refuses this as you type; a JSON import goes straight to
    // `product.add`, and `migration-56` no longer has an index to catch it.
    const { layer } = setup();

    const outcome = await run(layer, (product) =>
      Effect.gen(function* () {
        return yield* Effect.either(
          product.add({
            ...input("Kopi"),
            properties: [
              { key: "origin", value: "Aceh" },
              { key: "origin", value: "Java" },
            ],
          }),
        );
      }),
    );

    expect(outcome._tag).toBe("Left");
    if (outcome._tag === "Left") {
      expect((outcome.left as { message?: string }).message).toContain("origin");
    }
  });
});


type ActivityWrite = {
  action: string;
  entity: string | null;
  entity_id: string | null;
  entity_label: string | null;
  outcome: string;
  detail: string | null;
};

function activityWrites(db: ReturnType<typeof setup>["db"]): ActivityWrite[] {
  return db
    .query(
      `SELECT action, entity, entity_id, entity_label, outcome, detail
         FROM activity ORDER BY rowid`,
    )
    .all() as ActivityWrite[];
}

describe("product activity events", () => {
  test("product.add emits one product.create with its snapshot", async () => {
    const { db, layer } = setup();
    const id = await run(layer, (product) =>
      product.add({ ...input("Kopi"), note: "Enak", stocks: [{ value: 5, capital: 500 }] }),
    );

    const rows = activityWrites(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "product.create",
      entity: "product",
      entity_id: id,
      entity_label: "Kopi",
      outcome: "ok",
    });
    expect(JSON.parse(rows[0]!.detail!)).toEqual({
      name: "Kopi",
      note: "Enak",
      listings: [{ name: "Kopi", price: 1000, unit: 1 }],
      stock: { value: 5, capital: 500 },
      categories: [],
    });
  });

  test("product.delete reads its counts before the tombstones and emits product.delete", async () => {
    const { db, layer } = setup();
    const id = await run(layer, (product) => product.add(input("Kopi")));
    await run(layer, (product) => product.delete(id));

    const rows = activityWrites(db).filter((row) => row.action === "product.delete");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entity: "product",
      entity_id: id,
      entity_label: "Kopi",
    });
    expect(JSON.parse(rows[0]!.detail!)).toEqual({ name: "Kopi", listings: 1, lots: 1 });
  });

  test("an unchanged info save emits no event", async () => {
    const { db, layer } = setup();
    const id = await run(layer, (product) => product.add(input("Kopi")));
    await run(layer, (product) => product.set.info(id, { name: "Kopi", note: "" }));

    expect(activityWrites(db).map((row) => row.action)).toEqual(["product.create"]);
  });
});

describe("product import suppression", () => {
  test("product.add inside activity.suppress writes no per-product event", async () => {
    const { db, base, layer } = setup();
    await Effect.runPromise(
      Effect.gen(function* () {
        const product = yield* ProductService;
        const activity = yield* ActivityService;
        yield* activity.suppress(product.add(input("Kopi")));
      }).pipe(Effect.provide(Layer.mergeAll(base, layer))),
    );
    expect(activityWrites(db)).toHaveLength(0);
  });
});
