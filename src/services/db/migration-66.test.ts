/**
 * migration-66 — the records deleted while the journal lost their events.
 *
 * The old `record.delete` hard-deleted the record's `product_events` and patched
 * `stocks` by hand, so a device that later pulled those rows back (the scoped
 * product sync sends every event of a product) put the dead record's movement
 * into its lots — with no row to explain it and no record to open.
 *
 * The migration is SQL, so the only honest test is to run it against the real
 * schema (`makeTestDatabase` applies every migration) with the shape the bug left
 * behind, and again to prove it is idempotent.
 *
 * Run with:  bun test src/services/db/migration-66.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { makeTestDatabase } from "./test-support";

const REPAIR = readFileSync("src-tauri/src/database/61-70/migration-66.sql", "utf8");

type Db = ReturnType<typeof makeTestDatabase>["db"];

/** A deleted record, as the old delete left the header. */
function deletedRecord(db: Db, id: string, mode: "incoming" | "outcoming"): void {
  db.query(
    `INSERT INTO records (
        record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
        record_cashier, record_mode, record_pay, record_note, record_fix,
        record_customer_name, record_customer_phone, record_sub_total, record_total,
        record_updated_at, record_sync_at, record_deleted_at, record_flag, record_pair_id
      ) VALUES (?, 1, 1, 0, NULL, 'Ali', ?, 25000, '', 0, '', '', 25000, 25000, 2, 9, 2, 0, NULL)`,
  ).run(id, mode);
}

function event(
  db: Db,
  input: {
    id: string;
    at: number;
    value: number;
    capital: number;
    recordId: string | null;
    stockId: string;
  },
): void {
  db.query(
    `INSERT INTO product_events (
        product_event_id, product_event_created_at, product_event_sync_at,
        product_event_value, product_event_capital, product_event_note,
        product_id, stock_id, record_id
      ) VALUES (?, ?, 9, ?, ?, '', 'p1', ?, ?)`,
  ).run(input.id, input.at, input.value, input.capital, input.stockId, input.recordId);
}

function product(db: Db): void {
  db.exec(`
    INSERT INTO products (product_id, product_name, product_note, product_updated_at)
      VALUES ('p1', 'Kopi', '', 1);
    INSERT INTO stocks (
      stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
    ) VALUES ('s1', 'p1', 15, 1000, 1, 1), ('s2', 'p1', 4, 2000, 2, 2);
  `);
}

type EventRow = {
  product_event_id: string;
  product_event_value: number;
  product_event_capital: number;
  record_id: string | null;
  product_event_sync_at: number | null;
};

function events(db: Db): EventRow[] {
  return db
    .query("SELECT * FROM product_events ORDER BY product_event_id")
    .all() as EventRow[];
}

function lot(db: Db, id: string) {
  return db.query("SELECT stock_value, stock_capital FROM stocks WHERE stock_id = ?").get(id) as {
    stock_value: number;
    stock_capital: number;
  };
}

describe("the events of a record deleted by the old code", () => {
  test("are compensated, and the cached lots give the movement back", () => {
    const { db } = makeTestDatabase();
    product(db);
    deletedRecord(db, "r1", "outcoming");
    // The opening balance the journal does carry, then the purchase the dead
    // record wrote — still here, because another till (or the server) handed it
    // back, and already folded into `stocks` (10 + 5).
    event(db, { id: "open", at: 1, value: 10, capital: 1000, recordId: null, stockId: "s1" });
    event(db, { id: "ev1", at: 2, value: 5, capital: 1000, recordId: "r1", stockId: "s1" });
    // A sale of the same record on another lot, whose cached row was put back by
    // the old delete before the events returned: the compensation has to take the
    // units out again.
    event(db, { id: "ev2", at: 3, value: -2, capital: 2000, recordId: "r1", stockId: "s2" });

    db.exec(REPAIR);

    const rows = events(db);
    const sale = rows.filter((row) => row.record_id === "r1");
    expect(sale.map((row) => row.product_event_id)).toEqual([
      "ev1",
      "ev2",
      "void:ev1",
      "void:ev2",
    ]);
    expect(sale.map((row) => row.product_event_value)).toEqual([5, -2, -5, 2]);
    // The cost the lot keeps: the newest surviving statement, which is the
    // opening balance for `s1` and the lot's own row for `s2` (no other event).
    expect(sale.map((row) => row.product_event_capital)).toEqual([1000, 2000, 1000, 2000]);
    // Owed to the server, like any other local write — while the originals keep
    // the marker that says the server already has them.
    expect(rows.filter((row) => row.product_event_id.startsWith("void:")).map((row) => row.product_event_sync_at)).toEqual([null, null]);
    expect(rows.filter((row) => !row.product_event_id.startsWith("void:")).every((row) => row.product_event_sync_at === 9)).toBe(true);

    expect(lot(db, "s1")).toEqual({ stock_value: 10, stock_capital: 1000 });
    expect(lot(db, "s2")).toEqual({ stock_value: 6, stock_capital: 2000 });
  });

  test("are left alone on a second run", () => {
    const { db } = makeTestDatabase();
    product(db);
    deletedRecord(db, "r1", "outcoming");
    event(db, { id: "open", at: 1, value: 10, capital: 1000, recordId: null, stockId: "s1" });
    event(db, { id: "ev1", at: 2, value: 5, capital: 1000, recordId: "r1", stockId: "s1" });

    db.exec(REPAIR);
    const once = { events: events(db), lot: lot(db, "s1") };
    db.exec(REPAIR);

    expect(events(db)).toEqual(once.events);
    expect(lot(db, "s1")).toEqual(once.lot);
  });

  test("a live record's movement is not touched", () => {
    const { db } = makeTestDatabase();
    product(db);
    db.query(
      `INSERT INTO records (
          record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
          record_cashier, record_mode, record_pay, record_note, record_fix,
          record_customer_name, record_customer_phone, record_sub_total, record_total,
          record_updated_at, record_sync_at, record_deleted_at, record_flag, record_pair_id
        ) VALUES ('r2', 1, 1, 0, NULL, 'Ali', 'incoming', 25000, '', 0, '', '', 25000, 25000,
                  2, NULL, NULL, 0, NULL)`,
    ).run();
    event(db, { id: "open", at: 1, value: 10, capital: 1000, recordId: null, stockId: "s1" });
    event(db, { id: "ev9", at: 2, value: -4, capital: 1000, recordId: "r2", stockId: "s1" });

    db.exec(REPAIR);

    expect(events(db).map((row) => row.product_event_id)).toEqual(["ev9", "open"]);
    expect(lot(db, "s1")).toEqual({ stock_value: 15, stock_capital: 1000 });
  });
});
