/**
 * The journal's one edit: a `product_event` may be tombstoned, and nothing else
 * about it may change (SYNC-V2 §5.3).
 *
 * A voided event stays in the journal — the wire has no way to remove a row — so
 * "this movement no longer counts" has to travel as a row change. That makes
 * `product_event` the one append-only entity with a delete, and the merge rule has
 * to say who wins when the two sides disagree:
 *
 *   live → deleted   applied   (a delete wins)
 *   deleted → live   stale     (the live copy has not heard about it; keep ours,
 *                               stay dirty, push again)
 *   anything else    noop      (payloads are not compared)
 *
 * Run with:  bun test src/services/sync/journal.test.ts
 */
import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer } from "effect";
import { DatabaseService } from "../db";
import { makeTestDatabase } from "../db/test-support";
import { decide, mergePage, type MergeExecutor, type PullPage } from "./merge";
import { TABLES, type WireRow } from "./schema";

const DEF = TABLES["product_event"]!;

function row(over: Partial<WireRow> = {}): WireRow {
  return {
    product_event_id: "sale",
    product_event_created_at: 2,
    product_event_value: -4,
    product_event_capital: 1000,
    product_event_note: "",
    product_id: "p1",
    stock_id: "s1",
    record_id: "r1",
    product_event_deleted_at: null,
    ...over,
  };
}

describe("deciding a journal row", () => {
  test("a live incoming row changes nothing — payloads are not compared", () => {
    expect(decide(DEF, row(), row({ product_event_value: -9 }))).toBe("noop");
  });

  test("an incoming tombstone wins", () => {
    expect(decide(DEF, row(), row({ product_event_deleted_at: 7 }))).toBe("applied");
  });

  test("a live copy never resurrects a local tombstone", () => {
    expect(decide(DEF, row({ product_event_deleted_at: 7 }), row())).toBe("stale");
  });

  test("two tombstones agree", () => {
    expect(decide(DEF, row({ product_event_deleted_at: 7 }), row({ product_event_deleted_at: 9 }))).toBe(
      "noop",
    );
  });
});

type Db = ReturnType<typeof makeTestDatabase>["db"];
type DbService = Context.Tag.Service<typeof DatabaseService>;
type Harness = { db: Db; dbService: DbService; execute: MergeExecutor };

function setup(): Harness {
  const { db, layer } = makeTestDatabase();
  const dbService: DbService = Context.get(
    Effect.runSync(Effect.scoped(Layer.build(layer))),
    DatabaseService,
  );
  db.exec(`
    INSERT INTO products (product_id, product_name, product_note, product_updated_at)
      VALUES ('p1', 'Kopi', '', 1);
    INSERT INTO stocks (
      stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
    ) VALUES ('s1', 'p1', 6, 1000, 1, 1);
    INSERT INTO product_events (
      product_event_id, product_event_created_at, product_event_sync_at,
      product_event_value, product_event_capital, product_id, stock_id, record_id,
      product_event_note
    ) VALUES ('open', 1, 1, 10, 1000, 'p1', 's1', NULL, '');
  `);
  return {
    db,
    dbService,
    execute: (statements) =>
      Effect.sync(() => {
        for (const statement of statements) {
          db.query(statement.sql).run(...(statement.bindings ?? []));
        }
      }),
  };
}

function merge({ dbService, execute }: Harness, changes: PullPage["changes"]) {
  const page: PullPage = { changes, aggregates: [], deletions: [] };
  return Effect.runPromise(mergePage({ db: dbService, execute }, "product", page));
}

function sale(db: Db) {
  return db
    .query(
      `SELECT product_event_deleted_at, product_event_sync_at, product_event_value
         FROM product_events WHERE product_event_id = 'sale'`,
    )
    .get() as {
    product_event_deleted_at: number | null;
    product_event_sync_at: number | null;
    product_event_value: number;
  };
}

function lot(db: Db) {
  return db.query("SELECT stock_value, stock_capital FROM stocks WHERE stock_id = 's1'").get() as {
    stock_value: number;
    stock_capital: number;
  };
}

function insertSale(db: Db, deletedAt: number | null): void {
  db.query(
    `INSERT INTO product_events (
        product_event_id, product_event_created_at, product_event_sync_at,
        product_event_value, product_event_capital, product_id, stock_id, record_id,
        product_event_note, product_event_deleted_at
      ) VALUES ('sale', 2, 2, -4, 1000, 'p1', 's1', 'r1', '', ?)`,
  ).run(deletedAt);
}

describe("merging a pulled tombstone", () => {
  test("voids the row, marks it synced, and folds the lot without it", async () => {
    const harness = setup();
    const { db } = harness;
    insertSale(db, null);

    const outcome = await merge(harness, [
      { seq: 9, entity: "product_event", row: row({ product_event_deleted_at: 7 }) },
    ]);

    expect(outcome.decisions.get(9)).toBe("applied");
    expect(sale(db)).toEqual({
      product_event_deleted_at: 7,
      product_event_sync_at: 9,
      product_event_value: -4,
    });
    expect(lot(db)).toEqual({ stock_value: 10, stock_capital: 1000 });
  });

  test("a live incoming copy loses to a local tombstone, and stays owed", async () => {
    const harness = setup();
    const { db } = harness;
    insertSale(db, 7);
    db.exec("UPDATE product_events SET product_event_sync_at = NULL WHERE product_event_id = 'sale'");

    const outcome = await merge(harness, [
      { seq: 9, entity: "product_event", row: row() },
    ]);

    expect(outcome.decisions.get(9)).toBe("stale");
    // Still deleted, still dirty: this device's tombstone has not reached the
    // server yet, so the next push carries it.
    expect(sale(db)).toEqual({
      product_event_deleted_at: 7,
      product_event_sync_at: null,
      product_event_value: -4,
    });
  });

  test("a tombstone arriving before the movement inserts it already dead", async () => {
    const harness = setup();
    const { db } = harness;

    const outcome = await merge(harness, [
      { seq: 9, entity: "product_event", row: row({ product_event_deleted_at: 7 }) },
    ]);

    expect(outcome.decisions.get(9)).toBe("applied");
    expect(sale(db)).toEqual({
      product_event_deleted_at: 7,
      product_event_sync_at: 9,
      product_event_value: -4,
    });
    // The fold ran and left the movement out: the lot is the opening balance.
    expect(lot(db)).toEqual({ stock_value: 10, stock_capital: 1000 });
  });
});

describe("a record's tombstone arriving on this device", () => {
  /** The header of the record the fixture's sale belongs to. */
  function recordRow(deletedAt: number | null): WireRow {
    return {
      record_id: "r1",
      record_created_at: 1,
      record_paid_at: 1,
      record_rounding: 0,
      record_credit_at: null,
      record_cashier: "Ali",
      record_mode: "incoming",
      record_pay: 40000,
      record_note: "",
      record_fix: 0,
      record_customer_name: "",
      record_customer_phone: "",
      record_sub_total: 40000,
      record_total: 40000,
      record_updated_at: deletedAt === null ? 2 : 8,
      record_deleted_at: deletedAt,
      record_supplier_id: null,
      record_supplier_name: "",
      record_flag: 0,
      record_pair_id: null,
    };
  }

  function listing(): WireRow {
    return {
      record_listing_id: "rl1",
      record_listing_group_id: "rg1",
      product_event_id: "sale",
      product_id: "p1",
      record_listing_name: "Kopi",
      record_listing_kind: "retail",
      record_listing_unit: 1,
      record_listing_price: 10000,
      record_listing_qty: 4,
      record_listing_capital: 1000,
      record_listing_total: 40000,
    };
  }

  function deletedRecordHarness() {
    const harness = setup();
    harness.db.exec(`
      INSERT INTO records (
        record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
        record_cashier, record_mode, record_pay, record_note, record_fix,
        record_customer_name, record_customer_phone, record_sub_total, record_total,
        record_updated_at, record_sync_at, record_deleted_at, record_flag, record_pair_id
      ) VALUES ('r1', 1, 1, 0, NULL, 'Ali', 'incoming', 40000, '', 0, '', '', 40000, 40000,
                2, 2, NULL, 0, NULL);
    `);
    insertSale(harness.db, null);
    return harness;
  }

  test("voids the movement it wrote, and folds the product", async () => {
    const harness = deletedRecordHarness();

    const page: PullPage = {
      changes: [],
      deletions: [],
      aggregates: [
        {
          seq: 11,
          row: recordRow(7),
          children: {
            record_listings: [listing()],
            record_methods: [],
            record_extras: [],
            record_images: [],
            discounts: [],
          },
        },
      ],
    };
    const outcome = await Effect.runPromise(
      mergePage({ db: harness.dbService, execute: harness.execute }, "record", page),
    );

    expect(outcome.decisions.get(11)).toBe("applied");
    // The events belonged to another device's delete: they are voided here and
    // owed to the server, so this device can teach it too.
    expect(sale(harness.db)).toEqual({
      product_event_deleted_at: 7,
      product_event_sync_at: null,
      product_event_value: -4,
    });
    expect(lot(harness.db)).toEqual({ stock_value: 10, stock_capital: 1000 });
    expect(outcome.stockChanged).toBe(true);
  });

  test("a live record's page leaves the journal alone", async () => {
    const harness = deletedRecordHarness();

    const page: PullPage = {
      changes: [],
      deletions: [],
      aggregates: [
        {
          seq: 11,
          row: { ...recordRow(null), record_updated_at: 3, record_note: "diubah" },
          children: {
            record_listings: [listing()],
            record_methods: [],
            record_extras: [],
            record_images: [],
            discounts: [],
          },
        },
      ],
    };
    const outcome = await Effect.runPromise(
      mergePage({ db: harness.dbService, execute: harness.execute }, "record", page),
    );

    expect(outcome.decisions.get(11)).toBe("applied");
    expect(sale(harness.db).product_event_deleted_at).toBeNull();
    expect(outcome.stockChanged).toBe(false);
  });
});

describe("an event arriving after the tombstone that voids it", () => {
  test("is inserted already voided, and the product is folded without it", async () => {
    const harness = setup();
    const { db } = harness;
    // The record is already a tombstone here (the record group ran first), and the
    // server still serves the event live.
    db.exec(`
      INSERT INTO records (
        record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
        record_cashier, record_mode, record_pay, record_note, record_fix,
        record_customer_name, record_customer_phone, record_sub_total, record_total,
        record_updated_at, record_sync_at, record_deleted_at, record_flag, record_pair_id
      ) VALUES ('r1', 1, 1, 0, NULL, 'Ali', 'incoming', 40000, '', 0, '', '', 40000, 40000,
                2, 2, 7, 0, NULL);
    `);

    const outcome = await merge(harness, [
      { seq: 9, entity: "product_event", row: row() },
    ]);

    expect(outcome.decisions.get(9)).toBe("applied");
    // Inserted live by the append-only rule, then voided by the repair — and owed,
    // because the server's copy is still live.
    expect(sale(db)).toEqual({
      product_event_deleted_at: 7,
      product_event_sync_at: null,
      product_event_value: -4,
    });
    expect(lot(db)).toEqual({ stock_value: 10, stock_capital: 1000 });
    expect(outcome.stockChanged).toBe(true);
  });
});
