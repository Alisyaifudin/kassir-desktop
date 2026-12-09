/**
 * migration-66 — the tombstone on `product_events`, applied to the rows a deleted
 * record left behind.
 *
 * The old `record.delete` hard-deleted the record's `product_events` and patched
 * `stocks` by hand, so a device that later pulled those rows back (the scoped
 * product sync sends every event of a product) put the dead record's movement into
 * its lots — with no row to explain it and no record to open.
 *
 * The migration is SQL, so the only honest test is to run it against the real
 * schema (`makeTestDatabase` applies every migration) with the shape the bug left
 * behind.
 *
 * Run with:  bun test src/services/db/migration-66.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { makeTestDatabase } from "./test-support";

const REPAIR = readFileSync("src-tauri/src/database/61-70/migration-66.sql", "utf8");

type Db = ReturnType<typeof makeTestDatabase>["db"];

/** A deleted record, as the old delete left the header. */
function record(db: Db, id: string, deletedAt: number | null): void {
  db.query(
    `INSERT INTO records (
        record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
        record_cashier, record_mode, record_pay, record_note, record_fix,
        record_customer_name, record_customer_phone, record_sub_total, record_total,
        record_updated_at, record_sync_at, record_deleted_at, record_flag, record_pair_id
      ) VALUES (?, 1, 1, 0, NULL, 'Ali', 'outcoming', 25000, '', 0, '', '', 25000, 25000, 2, 9, ?, 0, NULL)`,
  ).run(id, deletedAt);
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
    ) VALUES ('s1', 'p1', 15, 3000, 1, 1), ('s2', 'p1', 4, 2000, 2, 2);
  `);
}

type EventRow = {
  product_event_id: string;
  product_event_value: number;
  product_event_capital: number;
  product_event_deleted_at: number | null;
  product_event_sync_at: number | null;
};

function events(db: Db): EventRow[] {
  return db
    .query(
      `SELECT product_event_id, product_event_value, product_event_capital,
              product_event_deleted_at, product_event_sync_at
         FROM product_events ORDER BY product_event_id`,
    )
    .all() as EventRow[];
}

function lots(db: Db) {
  return db
    .query("SELECT stock_id, stock_value, stock_capital FROM stocks ORDER BY stock_id")
    .all() as { stock_id: string; stock_value: number; stock_capital: number }[];
}

/**
 * The schema as it was before this migration: `makeTestDatabase` already applies
 * it, so the column is dropped first and the file then re-adds it. That keeps the
 * test on the real file instead of on a hand-copied repair half.
 */
function beforeTheMigration(db: Db): void {
  db.exec("ALTER TABLE product_events DROP COLUMN product_event_deleted_at");
}

describe("the events of a record deleted by the old code", () => {
  test("are tombstoned, and the cached lots give the movement back", () => {
    const { db } = makeTestDatabase();
    beforeTheMigration(db);
    product(db);
    record(db, "r1", 7);
    // The opening balance the journal does carry, then the purchase the dead
    // record wrote — still here, because another till (or the server) handed it
    // back, and already folded into `stocks` (10 + 5). The purchase is the newest
    // cost statement on the lot, which is what the tombstone has to undo.
    event(db, { id: "open", at: 1, value: 10, capital: 1000, recordId: null, stockId: "s1" });
    event(db, { id: "ev1", at: 2, value: 5, capital: 3000, recordId: "r1", stockId: "s1" });
    // A lot the same record opened: all of its events are about to be voided, so
    // the lot has nothing left and must go.
    event(db, { id: "ev2", at: 3, value: 4, capital: 2000, recordId: "r1", stockId: "s2" });

    db.exec(REPAIR);

    const rows = events(db);
    const sale = rows.filter((row) => row.product_event_id.startsWith("ev"));
    expect(sale.map((row) => row.product_event_deleted_at)).toEqual([7, 7]);
    // Owed to the server: the tombstone is a change like any other.
    expect(sale.map((row) => row.product_event_sync_at)).toEqual([null, null]);
    // The payload is untouched — the tombstone is the only edit an event has.
    expect(sale.map((row) => row.product_event_value)).toEqual([5, 4]);

    expect(lots(db)).toEqual([{ stock_id: "s1", stock_value: 10, stock_capital: 1000 }]);
  });

  test("a live record's movement is not touched", () => {
    const { db } = makeTestDatabase();
    beforeTheMigration(db);
    product(db);
    record(db, "r2", null);
    event(db, { id: "open", at: 1, value: 10, capital: 1000, recordId: null, stockId: "s1" });
    event(db, { id: "ev9", at: 2, value: 5, capital: 3000, recordId: "r2", stockId: "s1" });

    db.exec(REPAIR);

    const live = events(db).find((row) => row.product_event_id === "ev9")!;
    expect(live.product_event_deleted_at).toBeNull();
    expect(live.product_event_sync_at).toBe(9);
    expect(lots(db)).toEqual([
      { stock_id: "s1", stock_value: 15, stock_capital: 3000 },
      { stock_id: "s2", stock_value: 4, stock_capital: 2000 },
    ]);
  });

  test("an event that belongs to no record is never voided", () => {
    const { db } = makeTestDatabase();
    beforeTheMigration(db);
    product(db);
    record(db, "r1", 7);
    event(db, { id: "manual", at: 1, value: -2, capital: 1000, recordId: null, stockId: "s1" });

    db.exec(REPAIR);

    expect(events(db)[0]!.product_event_deleted_at).toBeNull();
  });
});
