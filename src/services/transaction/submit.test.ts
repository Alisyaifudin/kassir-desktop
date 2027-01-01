import type { Database } from "bun:sqlite";
import { describe, expect, spyOn, test } from "bun:test";
import { Context, Effect, Either, Layer } from "effect";
import { recalcDiscounts } from "~/lib/purchase";
import { DUAL_FLAG, METHOD_BASE_ID } from "~/lib/constants";
import { makeTestDatabase } from "../db/test-support";
import { activityOver } from "../activity/test-support";
import { ProductError, ProductService } from "../product";
import { ProductLive } from "../product/live";
import { RecordLive } from "../record/live";
import { RECORD_FLAG_ADJUSTMENT, RecordService } from "../record";
import {
  SubmitError,
  TransactionError,
  TransactionService,
  type DraftDiscount,
  type DraftExtra,
  type DraftListing,
  type DraftMethod,
  type DraftMode,
} from ".";
import { ImageLive } from "../image/live";
import { TransactionLive } from "./live";

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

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
  return { db, transactionLayer, recordLayer };
}

/** The catalog every test starts from: one product, two lots, one customer. */
function seed(db: Database) {
  db.exec(`
    INSERT INTO methods (method_id, method_internal_name, method_kind, method_updated_at)
      VALUES ('cash', 'Tunai', 'cash', 1), ('qris', 'QRIS', 'qris', 1),
             ('debit', 'Debit', 'debit', 1);
    INSERT INTO products (product_id, product_name, product_note, product_updated_at)
      VALUES ('p1', 'Kopi', '', 1);
    INSERT INTO listings (
      listing_id, product_id, listing_name, listing_price, listing_unit,
      listing_kind, listing_updated_at
    ) VALUES ('l1', 'p1', 'Kopi', 10000, 1, 'retail', 1);
    INSERT INTO stocks (
      stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
    ) VALUES ('s1', 'p1', 2, 1000, 1, 1), ('s2', 'p1', 5, 2000, 2, 2);
    INSERT INTO customers (customer_id, customer_name, customer_phone, customer_updated_at)
      VALUES ('c1', 'Siti', '0811', 1);
  `);
}

let lineSeq = 0;
function makeLine(overrides: Partial<DraftListing> = {}): DraftListing {
  lineSeq += 1;
  const price = overrides.price ?? 10000;
  const qty = overrides.qty ?? 4;
  return {
    id: `line-${lineSeq}`,
    listingId: "l1",
    name: "Kopi",
    code: "",
    unit: 1,
    price,
    qty,
    ...overrides,
    discounts: recalcDiscounts(price, qty, overrides.discounts ?? []),
  };
}

let methodSeq = 0;
function makeMethod(value = 40000, methodId = "cash"): DraftMethod {
  methodSeq += 1;
  return { id: `method-${methodSeq}`, methodId, value };
}

let extraSeq = 0;
function makeExtra(
  kind: DraftExtra["kind"],
  value: number,
  name = "Biaya",
  flag = 0,
): DraftExtra {
  extraSeq += 1;
  return { id: `extra-${extraSeq}`, name, kind, value, flag };
}

/** An extra the catalogue marks `dual`: the sale books a twin for it. */
function makeDual(kind: DraftExtra["kind"], value: number, name = "Biaya"): DraftExtra {
  return makeExtra(kind, value, name, DUAL_FLAG);
}

let discountSeq = 0;
function makeDiscount(kind: DraftDiscount["kind"], value: number): DraftDiscount {
  discountSeq += 1;
  return { id: `discount-${discountSeq}`, kind, value, eff: 0, total: 0 };
}

type SaleOptions = {
  mode?: DraftMode;
  lines?: DraftListing[];
  methods?: DraftMethod[];
  extras?: DraftExtra[];
  rounding?: number;
  fix?: number;
  note?: string;
  customerId?: string | null;
  customerName?: string;
  customerPhone?: string;
  supplierName?: string;
  credit?: boolean;
  /** The picked payment time on the draft; absent = "saat ini". */
  paidAt?: number;
  stored?: boolean;
  cashier?: string;
  secondSubmit?: boolean;
  seed?: (db: Database) => void;
};

type SaleResult = Either.Either<string, TransactionError | SubmitError>;

async function submit(options: SaleOptions = {}) {
  const { db, transactionLayer } = setup();
  seed(db);
  options.seed?.(db);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const tx = yield* TransactionService;
      const id = yield* tx.add.new(options.mode ?? "incoming");
      yield* tx.listings.set(id, options.lines ?? [makeLine()]);
      yield* tx.methods.set(id, options.methods ?? [makeMethod()]);
      yield* tx.set.fix(id, options.fix ?? 0);
      yield* tx.set.rounding(id, options.rounding ?? 0);
      if (options.paidAt !== undefined) yield* tx.set.paidAt(id, options.paidAt);
      if (options.note !== undefined) yield* tx.set.note(id, options.note);
      if (options.customerId !== undefined) yield* tx.set.customer(id, options.customerId);
      if (options.customerName !== undefined) {
        yield* tx.set.customerName(id, options.customerName);
      }
      if (options.customerPhone !== undefined) {
        yield* tx.set.customerPhone(id, options.customerPhone);
      }
      if (options.supplierName !== undefined) {
        yield* tx.set.supplierName(id, options.supplierName);
      }
      if (options.extras !== undefined) yield* tx.extras.set(id, options.extras);
      if (options.stored === true) yield* tx.set.store(id);

      const result = yield* Effect.either(
        tx.submit(id, { cashier: options.cashier ?? "Kasir", credit: options.credit }),
      );
      const second =
        options.secondSubmit === true
          ? yield* Effect.either(tx.submit(id, { cashier: "Kasir" }))
          : null;

      // Cancel the debounce the setters above armed; a successful submit has
      // already removed the draft, and the delete is then a no-op.
      yield* tx.delete.byId(id);
      return { result, second, id };
    }).pipe(Effect.provide(transactionLayer)),
  );

  return { ...outcome, db };
}

/**
 * A purchase arrives as its own cost lot: when its capital differs from every lot
 * the product holds, the commit creates a new `stocks` row. The till's success
 * depends on that lot being visible without a restart — the product page reads the
 * in-memory aggregate, and a submit that does not re-read the products it moved
 * leaves the lot out of it until the app reloads.
 */
describe("a purchase refreshes the product it stocked", () => {
  test("the new lot is in the product aggregate right after submit", async () => {
    const { db, layer } = makeTestDatabase();
    const base = Layer.mergeAll(layer, activityOver(layer));
    const productLayer = ProductLive.pipe(Layer.provide(base));
    const recordLayer = RecordLive.pipe(Layer.provide(Layer.mergeAll(base, productLayer)));
    const transactionLayer = TransactionLive.pipe(
      Layer.provide(layer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(layer))),
    );
    seed(db);

    const after = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const product = yield* ProductService;
        // Warm the aggregate first: a product nobody has read yet is trivially
        // correct, and the staleness only exists against a cached row.
        yield* product.get.all();

        const id = yield* tx.add.new("outcoming");
        // 3 pcs at 15.000: a capital (15.000) neither existing lot holds.
        yield* tx.listings.set(id, [makeLine({ price: 15_000, qty: 3 })]);
        yield* tx.methods.set(id, [makeMethod(45_000)]);
        yield* tx.set.fix(id, 0);
        yield* tx.set.rounding(id, 0);
        yield* Effect.either(tx.submit(id, { cashier: "Kasir" }));
        yield* tx.delete.byId(id);

        return yield* product.get.byId("p1");
      }).pipe(Effect.provide(Layer.merge(transactionLayer, productLayer))),
    );

    expect(after.stocks.map((stock) => stock.capital)).toContain(15_000);
    expect(after.stocks).toHaveLength(3);
  });
});

/**
 * The purchase's per-pc capital is stored money: it lands on the stock lot the
 * purchase opens and on the record line. Dividing the grand total by the pieces
 * does not always terminate (30.001 for 3 pcs), so it is rounded to the record's
 * `record_fix` at the one place it is derived — the same precision lot matching
 * and the product page's Modal column compare with.
 */
describe("a purchase stores capital at the record's precision", () => {
  test("an uneven grand total becomes a fixed-decimal capital", async () => {
    const { db, result } = await submit({
      mode: "outcoming",
      fix: 2,
      lines: [makeLine({ qty: 3, price: 10_000 })],
      extras: [makeExtra("number", 1, "Ongkir")],
    });

    const id = right(result);
    const [portion] = portionsOf(db, id);
    expect(portion.record_listing_capital).toBe(10_000.33);
    expect(stocksOf(db).map((stock) => stock.stock_capital)).toContain(10_000.33);
  });
});

// ---------------------------------------------------------------------------
// Assertion helpers
// ---------------------------------------------------------------------------

function submitError(result: SaleResult): SubmitError | null {
  if (result._tag !== "Left" || result.left._tag !== "SubmitError") return null;
  return result.left;
}

function transactionError(result: SaleResult): TransactionError | null {
  if (result._tag !== "Left" || result.left._tag !== "TransactionError") return null;
  return result.left;
}

function expectSubmitKind(result: SaleResult, kind: SubmitError["kind"]) {
  const error = submitError(result);
  expect(error).not.toBeNull();
  if (error !== null) expect(error.kind).toBe(kind);
}

function expectSubmitMessage(result: SaleResult, contains: string) {
  const error = submitError(result);
  expect(error).not.toBeNull();
  if (error !== null) expect(error.message).toContain(contains);
}

function expectTransactionMessage(result: SaleResult, contains: string) {
  const error = transactionError(result);
  expect(error).not.toBeNull();
  if (error !== null) expect(error.message).toContain(contains);
}

function right(result: SaleResult): string {
  expect(result._tag).toBe("Right");
  return result._tag === "Right" ? result.right : "";
}

type RecordRow = {
  record_id: string;
  record_paid_at: number;
  record_rounding: number;
  record_credit_at: number | null;
  record_cashier: string;
  record_mode: string;
  record_pay: number;
  record_note: string;
  record_fix: number;
  record_customer_name: string;
  record_customer_phone: string;
  record_sub_total: number;
  record_total: number;
  record_updated_at: number;
  record_sync_at: number | null;
  record_deleted_at: number | null;
};

type PortionRow = {
  record_listing_id: string;
  record_listing_group_id: string;
  record_id: string;
  product_event_id: string | null;
  product_id: string | null;
  record_listing_name: string;
  record_listing_kind: string;
  record_listing_unit: number;
  record_listing_price: number;
  record_listing_qty: number;
  record_listing_capital: number;
  record_listing_total: number;
};

type StockRow = { stock_id: string; stock_value: number; stock_capital: number };

type EventRow = {
  product_event_value: number;
  product_event_capital: number;
  stock_id: string | null;
};

type DiscountRow = {
  discount_group_id: string;
  record_listing_id: string;
  discount_kind: string;
  discount_value: number;
  discount_eff: number;
};

type ExtraRow = {
  record_extra_name: string;
  record_extra_value: number;
  record_extra_eff: number;
  record_extra_kind: string;
};

type MethodRow = { method_id: string; record_method_pay: number };
type CustomerRow = { customer_id: string; customer_name: string; customer_phone: string };

function recordOf(db: Database, id: string): RecordRow {
  return db.query("SELECT * FROM records WHERE record_id = ?").get(id) as RecordRow;
}
function portionsOf(db: Database, id: string): PortionRow[] {
  return db
    .query("SELECT * FROM record_listings WHERE record_id = ? ORDER BY rowid")
    .all(id) as PortionRow[];
}
function stocksOf(db: Database): StockRow[] {
  return db
    .query("SELECT stock_id, stock_value, stock_capital FROM stocks ORDER BY stock_id")
    .all() as StockRow[];
}
function eventsOf(db: Database, id: string): EventRow[] {
  return db
    .query(
      "SELECT * FROM product_events WHERE record_id = ? ORDER BY product_event_created_at, rowid",
    )
    .all(id) as EventRow[];
}
function discountsOf(db: Database, id: string): DiscountRow[] {
  return db
    .query(
      `SELECT d.* FROM discounts d
       JOIN record_listings rl ON rl.record_listing_id = d.record_listing_id
       WHERE rl.record_id = ? ORDER BY d.rowid`,
    )
    .all(id) as DiscountRow[];
}
function extrasOf(db: Database, id: string): ExtraRow[] {
  return db
    .query(
      `SELECT record_extra_name, record_extra_value, record_extra_eff, record_extra_kind
       FROM record_extras WHERE record_id = ? ORDER BY rowid`,
    )
    .all(id) as ExtraRow[];
}
function methodsOf(db: Database, id: string): MethodRow[] {
  return db
    .query("SELECT method_id, record_method_pay FROM record_methods WHERE record_id = ? ORDER BY rowid")
    .all(id) as MethodRow[];
}

/** The header fields a `dual` twin is judged on, plus its pair link. */
type TwinRow = {
  record_id: string;
  record_mode: string;
  record_paid_at: number | null;
  record_credit_at: number | null;
  record_pay: number;
  record_sub_total: number;
  record_total: number;
  record_rounding: number;
  record_fix: number;
  record_note: string;
  record_cashier: string;
  record_flag: number;
  record_pair_id: string | null;
  record_deleted_at: number | null;
};

function twinRowOf(db: Database, id: string): TwinRow {
  return db
    .query(
      `SELECT record_id, record_mode, record_paid_at, record_credit_at, record_pay,
              record_sub_total, record_total, record_rounding, record_fix, record_note,
              record_cashier, record_flag, record_pair_id, record_deleted_at
       FROM records WHERE record_id = ?`,
    )
    .get(id) as TwinRow;
}

/** The record this one is paired with; fails loudly when the pair is missing. */
function pairOf(db: Database, id: string): TwinRow {
  const pairId = twinRowOf(db, id).record_pair_id;
  expect(pairId).not.toBeNull();
  return twinRowOf(db, pairId ?? "");
}

/** Extras as the twin stores them, flag included. */
function flaggedExtrasOf(
  db: Database,
  id: string,
): { name: string; value: number; eff: number; kind: string; flag: number }[] {
  return db
    .query(
      `SELECT record_extra_name AS name, record_extra_value AS value,
              record_extra_eff AS eff, record_extra_kind AS kind,
              record_extra_flag AS flag
       FROM record_extras WHERE record_id = ? ORDER BY rowid`,
    )
    .all(id) as { name: string; value: number; eff: number; kind: string; flag: number }[];
}
function customersOf(db: Database): CustomerRow[] {
  return db
    .query("SELECT customer_id, customer_name, customer_phone FROM customers ORDER BY customer_name")
    .all() as CustomerRow[];
}
function count(
  db: Database,
  table: "records" | "record_listings" | "product_events" | "tx_records" | "tx_images",
) {
  return (db.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

// ---------------------------------------------------------------------------
// Guardrails: the draft is not eligible to submit
// ---------------------------------------------------------------------------

describe("TransactionService.submit — eligibility", () => {
  test("rejects a missing draft", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const keep = yield* tx.add.new("incoming");
        const result = yield* Effect.either(tx.submit("missing", { cashier: "Kasir" }));
        yield* tx.delete.byId(keep);
        return result;
      }).pipe(Effect.provide(transactionLayer)),
    );
    expectSubmitKind(result, "empty");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a parked (stored) cart", async () => {
    const { db, result } = await submit({ stored: true });
    expectSubmitKind(result, "stored");
    expect(count(db, "records")).toBe(0);
  });

  test("submits an outcoming (purchase) draft and snapshots its supplier", async () => {
    const { db, result } = await submit({ mode: "outcoming", supplierName: "Toko Sumber" });
    const recordId = right(result);
    const record = db
      .query(
        "SELECT record_mode, record_paid_at, record_credit_at, record_supplier_name FROM records WHERE record_id = ?",
      )
      .get(recordId) as {
      record_mode: string;
      record_paid_at: number | null;
      record_credit_at: number | null;
      record_supplier_name: string;
    };
    expect(record.record_mode).toBe("outcoming");
    expect(record.record_paid_at).not.toBeNull();
    expect(record.record_credit_at).toBeNull();
    expect(record.record_supplier_name).toBe("Toko Sumber");
    const event = db
      .query(
        "SELECT product_event_value, product_event_capital FROM product_events WHERE record_id = ?",
      )
      .get(recordId) as { product_event_value: number; product_event_capital: number };
    expect(event).toEqual({ product_event_value: 4, product_event_capital: 10000 });
    expect(count(db, "records")).toBe(1);
  });

  test("submits a cash purchase as a credit, ignoring payment and rounding", async () => {
    const { db, result } = await submit({
      mode: "outcoming",
      credit: true,
      rounding: 1000,
      supplierName: "Toko Sumber",
    });
    const recordId = right(result);
    const record = db
      .query(
        `SELECT record_paid_at, record_credit_at, record_pay, record_rounding,
                record_supplier_name
         FROM records WHERE record_id = ?`,
      )
      .get(recordId) as {
      record_paid_at: number | null;
      record_credit_at: number | null;
      record_pay: number;
      record_rounding: number;
      record_supplier_name: string;
    };
    expect(record.record_paid_at).toBeNull();
    expect(record.record_credit_at).not.toBeNull();
    expect(record.record_pay).toBe(0);
    expect(record.record_rounding).toBe(0);
    expect(record.record_supplier_name).toBe("Toko Sumber");
    expect(
      db
        .query("SELECT method_id, record_method_pay FROM record_methods WHERE record_id = ?")
        .get(recordId),
    ).toEqual({ method_id: "cash", record_method_pay: 0 });
    const event = db
      .query(
        "SELECT product_event_value AS value, product_event_capital AS capital FROM product_events WHERE record_id = ?",
      )
      .get(recordId) as { value: number; capital: number };
    expect(event).toEqual({ value: 4, capital: 10000 });
  });

  test("rejects a draft with no listings and no extras", async () => {
    const { db, result } = await submit({ lines: [] });
    expectSubmitKind(result, "empty");
    expect(count(db, "records")).toBe(0);
  });

  test("submits a sale that carries only extras", async () => {
    const { db, result } = await submit({
      lines: [],
      extras: [makeExtra("number", 5_000, "Ongkir")],
      methods: [makeMethod(5_000)],
    });
    const recordId = right(result);
    const record = recordOf(db, recordId);
    // No goods, so no subtotal and no stock movement: the fee is the sale.
    expect(record.record_sub_total).toBe(0);
    expect(record.record_total).toBe(5_000);
    expect(extrasOf(db, recordId)).toEqual([
      { record_extra_name: "Ongkir", record_extra_value: 5000, record_extra_eff: 5000, record_extra_kind: "number" },
    ]);
    expect(portionsOf(db, recordId)).toEqual([]);
    expect(eventsOf(db, recordId)).toEqual([]);
    expect(methodsOf(db, recordId)).toEqual([{ method_id: "cash", record_method_pay: 5_000 }]);
  });

  test("still rejects an extras-only cart with no money in it", async () => {
    // A percent extra on a zero subtotal is worth zero, so the sale has nothing
    // to pay for and must not be stored as an empty record.
    const { db, result } = await submit({
      lines: [],
      extras: [makeExtra("percent", 10, "Pajak")],
      methods: [makeMethod(5_000)],
    });
    expectSubmitKind(result, "payment");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a purchase with extras but no listings", async () => {
    // A purchase is the goods: nothing arrives, no capital is allocated.
    const { db, result } = await submit({
      mode: "outcoming",
      lines: [],
      extras: [makeExtra("number", 5_000, "Ongkir")],
      methods: [makeMethod(5_000)],
    });
    expectSubmitKind(result, "empty");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a draft whose lines all have qty 0", async () => {
    const { db, result } = await submit({ lines: [makeLine({ qty: 0 })] });
    expectSubmitKind(result, "empty");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a draft whose only line has NaN qty", async () => {
    const { db, result } = await submit({ lines: [makeLine({ qty: Number.NaN })] });
    expectSubmitKind(result, "empty");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a manual line with a blank name", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ listingId: null, name: "   " })],
    });
    expectSubmitKind(result, "name");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a manual line with unit 0", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ listingId: null, name: "Baru", unit: 0 })],
    });
    expectSubmitKind(result, "code");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a manual line with a fractional unit", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ listingId: null, name: "Baru", unit: 1.5 })],
    });
    expectSubmitKind(result, "code");
    expect(count(db, "records")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Guardrails: money
// ---------------------------------------------------------------------------

describe("TransactionService.submit — payment", () => {
  test("rejects a zero-total sale", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ price: 0 })],
      methods: [makeMethod(40000)],
    });
    expectSubmitKind(result, "payment");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects underpayment", async () => {
    const { db, result } = await submit({ methods: [makeMethod(30000)] });
    expectSubmitKind(result, "payment");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a discount that eats the whole line", async () => {
    // 100% of a Rp40.000 line leaves nothing to pay for.
    const { db, result } = await submit({
      lines: [makeLine({ discounts: [makeDiscount("percent", 100)] })],
      methods: [makeMethod(40000)],
    });
    expectSubmitKind(result, "price");
    expectSubmitMessage(result, "Diskon Kopi");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a pcs discount larger than the quantity", async () => {
    // `pcs: 9` on four pieces is 9 × the price — clamped to the line, so the
    // line is fully discounted and the sale is refused rather than stored.
    const { db, result } = await submit({
      lines: [makeLine({ discounts: [makeDiscount("pcs", 9)] })],
      methods: [makeMethod(40000)],
    });
    expectSubmitKind(result, "price");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a negative total from a deduction larger than the goods", async () => {
    // A −50.000 "extra" on a 40.000 sale used to be storable: `grand` is
    // negative, the tender is "enough", and the change reads positive.
    const { db, result } = await submit({
      extras: [makeExtra("number", -50000)],
      methods: [makeMethod(40000)],
    });
    expectSubmitKind(result, "payment");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a change that rounds negative at the draft's fix", async () => {
    // 100.005 at fix 2 is 100.01; 100.00 would leave -0.01.
    const { db, result } = await submit({
      lines: [makeLine({ price: 100.005, qty: 1 })],
      methods: [makeMethod(100)],
      fix: 2,
    });
    expectSubmitKind(result, "payment");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a negative line price before payment", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ price: -100, qty: 4 })],
      methods: [],
    });
    expectSubmitKind(result, "price");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a method the catalog does not know", async () => {
    const { db, result } = await submit({ methods: [makeMethod(40000, "nope")] });
    // `record_methods.method_id` is deliberately not a foreign key any more
    // (SYNC-V2 §7.2), so the write path names the missing method itself.
    expectTransactionMessage(result, "Metode tidak ditemukan");
    expect(transactionError(result)?.message).not.toContain("FOREIGN KEY");
    expect(count(db, "records")).toBe(0);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 2, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 5, stock_capital: 2000 },
    ]);
  });

  test("accepts change, rounding and a split payment", async () => {
    const { db, result } = await submit({
      rounding: 500,
      methods: [makeMethod(20000, "cash"), makeMethod(21000, "qris")],
    });
    const id = right(result);
    const record = recordOf(db, id);
    expect(record.record_total).toBe(40000);
    expect(record.record_rounding).toBe(500);
    expect(record.record_pay).toBe(41000);
    expect(record.record_fix).toBe(0);
    expect(methodsOf(db, id)).toEqual([
      { method_id: "cash", record_method_pay: 20000 },
      { method_id: "qris", record_method_pay: 21000 },
    ]);
  });

  test("filters zero-value methods and keeps the rest", async () => {
    const { db, result } = await submit({
      methods: [makeMethod(40000, "cash"), makeMethod(0, "qris"), makeMethod(0, "debit")],
    });
    const id = right(result);
    expect(methodsOf(db, id)).toEqual([{ method_id: "cash", record_method_pay: 40000 }]);
    expect(recordOf(db, id).record_pay).toBe(40000);
  });
});

// ---------------------------------------------------------------------------
// Guardrails: listings and stock
// ---------------------------------------------------------------------------

describe("TransactionService.submit — listings", () => {
  test("rejects a manual code that an existing listing already owns", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE listings SET listing_code = 'abc' WHERE listing_id = 'l1'");
      },
      lines: [makeLine({ listingId: null, name: "Baru", code: "ABC", price: 10000, qty: 1 })],
      methods: [makeMethod(10000)],
    });
    expectTransactionMessage(result, "sudah dipakai");
    expect(count(db, "records")).toBe(0);
    expect(count(db, "record_listings")).toBe(0);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 2, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 5, stock_capital: 2000 },
    ]);
  });

  test("rejects two manual lines that share a code", async () => {
    const { db, result } = await submit({
      lines: [
        makeLine({ listingId: null, name: "A", code: "abc", price: 5000, qty: 1 }),
        makeLine({ listingId: null, name: "B", code: "ABC", price: 5000, qty: 1 }),
      ],
      methods: [makeMethod(10000)],
    });
    expectTransactionMessage(result, "lebih dari satu");
    expect(count(db, "records")).toBe(0);
    expect(count(db, "record_listings")).toBe(0);
  });

  test("rejects a non-finite qty that slips past the qty > 0 filter", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ qty: Number.POSITIVE_INFINITY })],
      methods: [makeMethod(Number.POSITIVE_INFINITY)],
    });
    expectTransactionMessage(result, "Jumlah barang tidak valid");
    expect(count(db, "records")).toBe(0);
  });

  test("rejects a manual code that matches an owned code in another case", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE listings SET listing_code = 'AbC' WHERE listing_id = 'l1'");
      },
      lines: [makeLine({ listingId: null, name: "Baru", code: "ABC", price: 1000, qty: 1 })],
      methods: [makeMethod(1000)],
    });
    expectTransactionMessage(result, "sudah dipakai");
    expect(count(db, "records")).toBe(0);
  });

  test("allows a manual code whose only owner is soft-deleted", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec(`
          UPDATE listings
          SET listing_code = 'abc', listing_deleted_at = 1
          WHERE listing_id = 'l1';
        `);
      },
      lines: [makeLine({ listingId: null, name: "Baru", code: "ABC", price: 1000, qty: 1 })],
      methods: [makeMethod(1000)],
    });
    const id = right(result);
    const listing = db
      .query("SELECT listing_code FROM listings WHERE listing_id <> 'l1'")
      .get() as { listing_code: string };
    expect(listing).toEqual({ listing_code: "abc" });
    expect(recordOf(db, id).record_total).toBe(1000);
  });

  test("carries the line's kind into the record snapshot", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ kind: "grosir" })],
      methods: [makeMethod(40000)],
    });
    const id = right(result);
    // One row per lot portion; every portion keeps the entered line's label.
    const kinds = new Set(portionsOf(db, id).map((row) => row.record_listing_kind));
    expect(kinds).toEqual(new Set(["grosir"]));
  });

  test("stores an empty kind for an unlabelled manual line", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ listingId: null, name: "Barang Baru", code: "", price: 5000, qty: 1 })],
      methods: [makeMethod(5000)],
    });
    const id = right(result);
    expect(portionsOf(db, id).map((row) => row.record_listing_kind)).toEqual([""]);
    const listing = db
      .query("SELECT listing_kind FROM listings WHERE listing_id <> 'l1'")
      .get() as { listing_kind: string };
    expect(listing).toEqual({ listing_kind: "" });
  });

  test("treats a deleted catalog listing as a no-stock line", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE listings SET listing_deleted_at = 1 WHERE listing_id = 'l1'");
      },
    });
    const id = right(result);
    const portions = portionsOf(db, id);
    expect(portions).toHaveLength(1);
    expect(portions[0].product_id).toBeNull();
    expect(portions[0].product_event_id).toBeNull();
    expect(portions[0].record_listing_qty).toBe(4);
    expect(portions[0].record_listing_capital).toBe(0);
    expect(portions[0].record_listing_total).toBe(40000);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 2, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 5, stock_capital: 2000 },
    ]);
  });

  test("drops a negative-qty line and submits the rest", async () => {
    const { db, result } = await submit({
      lines: [makeLine(), makeLine({ name: "Minus", price: 99999, qty: -2 })],
    });
    const id = right(result);
    expect(portionsOf(db, id)).toHaveLength(2);
    expect(recordOf(db, id).record_total).toBe(40000);
    expect(portionsOf(db, id).every((portion) => portion.record_listing_name === "Kopi")).toBe(
      true,
    );
  });

  test("drops a zero-qty line without writing it", async () => {
    const { db, result } = await submit({
      lines: [
        makeLine(),
        makeLine({ name: "Gratis", price: 99999, qty: 0 }),
      ],
    });
    const id = right(result);
    expect(portionsOf(db, id)).toHaveLength(2);
    expect(recordOf(db, id).record_sub_total).toBe(40000);
    expect(portionsOf(db, id).every((portion) => portion.record_listing_name === "Kopi")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Payment time
// ---------------------------------------------------------------------------

describe("TransactionService.submit — payment time", () => {
  const NOW = 1_760_000_000_000;

  function clock() {
    return spyOn(Date, "now").mockReturnValue(NOW);
  }

  test("`saat ini` (no pick) settles at the clock", async () => {
    const tick = clock();
    try {
      const { db, result } = await submit({ methods: [makeMethod(40000)] });
      const id = right(result);
      expect(recordOf(db, id).record_paid_at).toBe(NOW);
    } finally {
      tick.mockRestore();
    }
  });

  test("a picked time is what the record is paid at", async () => {
    const tick = clock();
    try {
      const picked = NOW - 3 * 60 * 60 * 1000;
      const { db, result } = await submit({
        methods: [makeMethod(40000)],
        paidAt: picked,
      });
      const id = right(result);
      // Backdating is the point: the chosen wall clock, not commit time.
      expect(recordOf(db, id).record_paid_at).toBe(picked);
    } finally {
      tick.mockRestore();
    }
  });

  test("a pick in the future is clamped to now", async () => {
    const tick = clock();
    try {
      const { db, result } = await submit({
        methods: [makeMethod(40000)],
        paidAt: NOW + 24 * 60 * 60 * 1000,
      });
      const id = right(result);
      expect(recordOf(db, id).record_paid_at).toBe(NOW);
    } finally {
      tick.mockRestore();
    }
  });

  test("a credit sale ignores the pick and stores no paid_at", async () => {
    const tick = clock();
    try {
      const { db, result } = await submit({
        credit: true,
        paidAt: NOW - 60_000,
        methods: [makeMethod(40000)],
      });
      const id = right(result);
      const record = recordOf(db, id);
      expect(record.record_paid_at).toBeNull();
      expect(record.record_credit_at).toBe(NOW);
    } finally {
      tick.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Stock movement
// ---------------------------------------------------------------------------

describe("TransactionService.submit — stock", () => {
  test("drains the oldest lots first and copies each lot's capital", async () => {
    const { db, result } = await submit();
    const id = right(result);
    const record = recordOf(db, id);
    expect(record.record_total).toBe(40000);
    expect(record.record_sub_total).toBe(40000);
    expect(record.record_pay).toBe(40000);
    expect(record.record_credit_at).toBeNull();
    expect(record.record_mode).toBe("incoming");
    expect(record.record_cashier).toBe("Kasir");

    expect(portionsOf(db, id).map((portion) => ({
      qty: portion.record_listing_qty,
      capital: portion.record_listing_capital,
      total: portion.record_listing_total,
      price: portion.record_listing_price,
      unit: portion.record_listing_unit,
      product: portion.product_id,
      event: portion.product_event_id === null ? null : "event",
    }))).toEqual([
      { qty: 2, capital: 1000, total: 20000, price: 10000, unit: 1, product: "p1", event: "event" },
      { qty: 2, capital: 2000, total: 20000, price: 10000, unit: 1, product: "p1", event: "event" },
    ]);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 3, stock_capital: 2000 },
    ]);
    expect(eventsOf(db, id).map((event) => [event.product_event_value, event.product_event_capital])).toEqual([
      [-2, 1000],
      [-2, 2000],
    ]);
    expect(count(db, "tx_records")).toBe(0);
  });

  test("lets the last lot go negative when the stock is short", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE stocks SET stock_value = 1 WHERE stock_id = 's2'");
      },
    });
    const id = right(result);
    expect(portionsOf(db, id).map((portion) => portion.record_listing_qty)).toEqual([2, 2]);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "s2", stock_value: -1, stock_capital: 2000 },
    ]);
  });

  test("lets the last lot absorb the whole sale when every lot is empty", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE stocks SET stock_value = 0");
      },
    });
    const id = right(result);
    const portions = portionsOf(db, id);
    expect(portions).toHaveLength(1);
    expect(portions[0].record_listing_qty).toBe(4);
    expect(portions[0].record_listing_capital).toBe(2000);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "s2", stock_value: -4, stock_capital: 2000 },
    ]);
    expect(eventsOf(db, id).map((event) => event.product_event_value)).toEqual([-4]);
  });

  test("skips empty lots in the middle and drains the older and newer ones", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec(`
          INSERT INTO products (product_id, product_name, product_note, product_updated_at)
            VALUES ('p2', 'Teh', '', 1);
          INSERT INTO listings (
            listing_id, product_id, listing_name, listing_price, listing_unit,
            listing_kind, listing_updated_at
          ) VALUES ('l2', 'p2', 'Teh', 1000, 1, 'retail', 1);
          INSERT INTO stocks (
            stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
          ) VALUES ('z1', 'p2', 5, 100, 1, 1), ('z2', 'p2', 0, 200, 2, 2),
                   ('z3', 'p2', 3, 300, 3, 3);
        `);
      },
      lines: [makeLine({ listingId: "l2", name: "Teh", price: 1000, qty: 10 })],
      methods: [makeMethod(10000)],
    });
    const id = right(result);
    expect(portionsOf(db, id).map((portion) => [portion.record_listing_qty, portion.record_listing_capital])).toEqual([
      [5, 100],
      [5, 300],
    ]);
    const lots = db
      .query("SELECT stock_id, stock_value FROM stocks WHERE product_id = 'p2' ORDER BY stock_id")
      .all() as { stock_id: string; stock_value: number }[];
    expect(lots).toEqual([
      { stock_id: "z1", stock_value: 0 },
      { stock_id: "z2", stock_value: 0 },
      { stock_id: "z3", stock_value: -2 },
    ]);
  });

  test("opens a negative lot at zero capital when the product has no lot", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec(`
          INSERT INTO products (product_id, product_name, product_note, product_updated_at)
            VALUES ('p2', 'Teh', '', 1);
          INSERT INTO listings (
            listing_id, product_id, listing_name, listing_price, listing_unit,
            listing_kind, listing_updated_at
          ) VALUES ('l2', 'p2', 'Teh', 5000, 1, 'retail', 1);
        `);
      },
      lines: [makeLine({ listingId: "l2", name: "Teh", price: 5000, qty: 2 })],
      methods: [makeMethod(10000)],
    });
    const id = right(result);
    const portion = portionsOf(db, id)[0];
    expect(portion.product_id).toBe("p2");
    expect(portion.record_listing_qty).toBe(2);
    expect(portion.record_listing_capital).toBe(0);
    expect(portion.record_listing_total).toBe(10000);
    const lot = db
      .query("SELECT stock_id, stock_value, stock_capital FROM stocks WHERE product_id = 'p2'")
      .get() as StockRow;
    expect(lot.stock_value).toBe(-2);
    expect(lot.stock_capital).toBe(0);
    expect(eventsOf(db, id).map((event) => [event.product_event_value, event.product_event_capital])).toEqual([
      [-2, 0],
    ]);
  });

  test("depletes across two lines of the same product", async () => {
    const { db, result } = await submit({
      lines: [
        makeLine({ qty: 3 }),
        makeLine({ qty: 4 }),
      ],
      methods: [makeMethod(70000)],
    });
    const id = right(result);
    const portions = portionsOf(db, id);
    expect(portions).toHaveLength(3);
    expect(portions.map((portion) => [portion.record_listing_qty, portion.record_listing_capital])).toEqual([
      [2, 1000],
      [1, 2000],
      [4, 2000],
    ]);
    expect(new Set(portions.map((portion) => portion.record_listing_group_id)).size).toBe(2);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 0, stock_capital: 2000 },
    ]);
    expect(recordOf(db, id).record_total).toBe(70000);
  });

  test("converts a listing unit into pcs and stores a per-pc price", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec(`
          INSERT INTO products (product_id, product_name, product_note, product_updated_at)
            VALUES ('p2', 'Paket', '', 1);
          INSERT INTO listings (
            listing_id, product_id, listing_name, listing_price, listing_unit,
            listing_kind, listing_updated_at
          ) VALUES ('l2', 'p2', 'Paket', 10000, 2, 'retail', 1);
          INSERT INTO stocks (
            stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
          ) VALUES ('z1', 'p2', 2, 1000, 1, 1), ('z2', 'p2', 5, 2000, 2, 2);
        `);
      },
      lines: [makeLine({ listingId: "l2", name: "Paket", price: 10000, qty: 3, unit: 2 })],
      methods: [makeMethod(30000)],
    });
    const id = right(result);
    const portions = portionsOf(db, id);
    expect(portions.map((portion) => ({
      qty: portion.record_listing_qty,
      price: portion.record_listing_price,
      unit: portion.record_listing_unit,
      total: portion.record_listing_total,
    }))).toEqual([
      { qty: 2, price: 5000, unit: 2, total: 10000 },
      { qty: 4, price: 5000, unit: 2, total: 20000 },
    ]);
    expect(recordOf(db, id).record_total).toBe(30000);
    expect(stocksOf(db).filter((stock) => stock.stock_id.startsWith("z"))).toEqual([
      { stock_id: "z1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "z2", stock_value: 1, stock_capital: 2000 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Manual products and listings
// ---------------------------------------------------------------------------

describe("TransactionService.submit — manual lines", () => {
  test("creates the product, listing and negative lot", async () => {
    const { db, result } = await submit({
      lines: [
        makeLine({ listingId: null, name: "  Barang Baru  ", code: " NEW-1 ", price: 5000, qty: 2 }),
      ],
      methods: [makeMethod(10000)],
    });
    const id = right(result);
    const product = db
      .query("SELECT product_id, product_name FROM products WHERE product_id <> 'p1'")
      .get() as { product_id: string; product_name: string };
    expect(product.product_name).toBe("Barang Baru");
    const listing = db
      .query(
        "SELECT listing_code, listing_price, listing_unit FROM listings WHERE listing_id <> 'l1'",
      )
      .get() as {
      listing_code: string;
      listing_price: number;
      listing_unit: number;
    };
    expect(listing).toEqual({
      listing_code: "new-1",
      listing_price: 5000,
      listing_unit: 1,
    });
    const portion = portionsOf(db, id)[0];
    expect(portion.product_id).toBe(product.product_id);
    expect(portion.record_listing_qty).toBe(2);
    expect(portion.record_listing_capital).toBe(0);
    const lot = db
      .query("SELECT stock_value, stock_capital FROM stocks WHERE product_id = ?")
      .get(product.product_id) as { stock_value: number; stock_capital: number };
    expect(lot).toEqual({ stock_value: -2, stock_capital: 0 });
  });

  test("allows a manual line with no code", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ listingId: null, name: "Tanpa Kode", code: "", price: 5000, qty: 1 })],
      methods: [makeMethod(5000)],
    });
    const id = right(result);
    const listing = db
      .query("SELECT listing_code FROM listings WHERE listing_id <> 'l1'")
      .get() as { listing_code: string | null };
    expect(listing).toEqual({ listing_code: null });
    expect(portionsOf(db, id)[0].record_listing_capital).toBe(0);
  });

  test("creates a new product even when the name matches an existing one", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ listingId: null, name: "Kopi", code: "", price: 5000, qty: 1 })],
      methods: [makeMethod(5000)],
    });
    expect(result._tag).toBe("Right");
    const products = db.query("SELECT product_id FROM products").all() as { product_id: string }[];
    expect(products).toHaveLength(2);
    expect(products.map((row) => row.product_id)).toContain("p1");
    expect(count(db, "records")).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Money shaping: extras, discounts, fixes
// ---------------------------------------------------------------------------

describe("TransactionService.submit — extras and discounts", () => {
  test("compounds percent extras in order and filters zero extras", async () => {
    const { db, result } = await submit({
      extras: [
        makeExtra("percent", 10, "Pajak"),
        makeExtra("percent", 10, "Servis"),
        makeExtra("number", 0, "Nol"),
      ],
      methods: [makeMethod(48400)],
    });
    const id = right(result);
    expect(recordOf(db, id).record_total).toBe(48400);
    expect(extrasOf(db, id)).toEqual([
      { record_extra_name: "Pajak", record_extra_value: 10, record_extra_eff: 4000, record_extra_kind: "percent" },
      { record_extra_name: "Servis", record_extra_value: 10, record_extra_eff: 4400, record_extra_kind: "percent" },
    ]);
  });

  test("supports a negative flat extra as a deduction", async () => {
    const { db, result } = await submit({
      extras: [makeExtra("number", -5000, "Diskon tambahan")],
      methods: [makeMethod(35000)],
    });
    const id = right(result);
    expect(recordOf(db, id).record_total).toBe(35000);
    expect(extrasOf(db, id)).toEqual([
      { record_extra_name: "Diskon tambahan", record_extra_value: -5000, record_extra_eff: -5000, record_extra_kind: "number" },
    ]);
  });

  test("stores discounts per portion with a shared group id and filters zero eff", async () => {
    const { db, result } = await submit({
      lines: [
        makeLine({
          discounts: [
            makeDiscount("percent", 10),
            makeDiscount("number", 1000),
            makeDiscount("percent", 0),
          ],
        }),
      ],
      methods: [makeMethod(35000)],
    });
    const id = right(result);
    expect(recordOf(db, id).record_sub_total).toBe(35000);
    expect(recordOf(db, id).record_total).toBe(35000);
    const discounts = discountsOf(db, id);
    expect(discounts).toHaveLength(4); // 2 discounts × 2 portions
    const groups = new Map<string, DiscountRow[]>();
    for (const discount of discounts) {
      const list = groups.get(discount.discount_group_id) ?? [];
      list.push(discount);
      groups.set(discount.discount_group_id, list);
    }
    expect(groups.size).toBe(2);
    expect([...groups.values()].map((list) => list.reduce((sum, row) => sum + row.discount_eff, 0)).sort((a, b) => b - a)).toEqual([
      4000,
      1000,
    ]);
    expect(portionsOf(db, id).map((portion) => portion.record_listing_total)).toEqual([17500, 17500]);
  });

  test("supports a pcs discount", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ discounts: [makeDiscount("pcs", 0.5)] })],
      methods: [makeMethod(35000)],
    });
    const id = right(result);
    expect(recordOf(db, id).record_total).toBe(35000);
    expect(discountsOf(db, id).map((row) => [row.discount_kind, row.discount_value])).toEqual([
      ["pcs", 0.5],
      ["pcs", 0.5],
    ]);
  });

  test("rounds pay and the grand total at fix 2 while storing full line precision", async () => {
    const { db, result } = await submit({
      lines: [makeLine({ price: 100.004, qty: 1 })],
      methods: [makeMethod(100.01)],
      fix: 2,
    });
    const id = right(result);
    const record = recordOf(db, id);
    expect(record.record_fix).toBe(2);
    expect(record.record_total).toBe(100.004);
    expect(record.record_pay).toBe(100.01);
    expect(record.record_rounding).toBe(0);
  });

  test("supports negative rounding", async () => {
    const { db, result } = await submit({
      rounding: -1000,
      methods: [makeMethod(39000)],
      fix: 2,
    });
    const id = right(result);
    const record = recordOf(db, id);
    expect(record.record_total).toBe(40000);
    expect(record.record_rounding).toBe(-1000);
    expect(record.record_pay).toBe(39000);
    expect(record.record_fix).toBe(2);
  });

  test("stores the note, mode and timestamps", async () => {
    const before = Date.now();
    const { db, result } = await submit({ note: "Catatan penjualan" });
    const id = right(result);
    const record = recordOf(db, id);
    expect(record.record_note).toBe("Catatan penjualan");
    expect(record.record_mode).toBe("incoming");
    expect(record.record_paid_at).toBeGreaterThanOrEqual(before);
    expect(record.record_updated_at).toBeGreaterThanOrEqual(before);
    expect(record.record_sync_at).toBeNull();
    expect(record.record_deleted_at).toBeNull();
    expect(record.record_credit_at).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Customer
// ---------------------------------------------------------------------------

describe("TransactionService.submit — customer", () => {
  test("copies an existing customer's name and phone", async () => {
    const { db, result } = await submit({ customerId: "c1" });
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("Siti");
    expect(recordOf(db, id).record_customer_phone).toBe("0811");
    expect(customersOf(db)).toHaveLength(1);
  });

  test("creates a typed new customer with its phone", async () => {
    const { db, result } = await submit({ customerName: "Budi", customerPhone: "0812" });
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("Budi");
    expect(recordOf(db, id).record_customer_phone).toBe("0812");
    expect(customersOf(db).map((customer) => [customer.customer_name, customer.customer_phone])).toEqual([
      ["Budi", "0812"],
      ["Siti", "0811"],
    ]);
  });

  test("reuses an existing customer whose name matches case-insensitively", async () => {
    const { db, result } = await submit({ customerName: "siti", customerPhone: "0000" });
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("Siti");
    expect(recordOf(db, id).record_customer_phone).toBe("0811");
    expect(customersOf(db)).toHaveLength(1);
  });

  test("writes empty customer fields when none is chosen", async () => {
    const { db, result } = await submit();
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("");
    expect(recordOf(db, id).record_customer_phone).toBe("");
    expect(customersOf(db)).toHaveLength(1);
  });

  test("ignores a soft-deleted customer id even with pending text", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE customers SET customer_deleted_at = 1 WHERE customer_id = 'c1'");
      },
      customerId: "c1",
      customerName: "Budi",
      customerPhone: "0812",
    });
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("");
    expect(recordOf(db, id).record_customer_phone).toBe("");
    expect(customersOf(db)).toHaveLength(1);
  });

  test("creates a new customer when the only name match is soft-deleted", async () => {
    const { db, result } = await submit({
      seed: (db) => {
        db.exec("UPDATE customers SET customer_deleted_at = 1 WHERE customer_id = 'c1'");
      },
      customerName: "Siti",
      customerPhone: "0000",
    });
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("Siti");
    expect(recordOf(db, id).record_customer_phone).toBe("0000");
    const active = db
      .query(
        "SELECT customer_name, customer_phone FROM customers WHERE customer_deleted_at IS NULL",
      )
      .all() as { customer_name: string; customer_phone: string }[];
    expect(active).toEqual([{ customer_name: "Siti", customer_phone: "0000" }]);
    expect(customersOf(db)).toHaveLength(2);
  });

  test("ignores pending text when the customer id no longer exists", async () => {
    const { db, result } = await submit({
      customerId: "missing",
      customerName: "Budi",
      customerPhone: "0812",
    });
    const id = right(result);
    expect(recordOf(db, id).record_customer_name).toBe("");
    expect(recordOf(db, id).record_customer_phone).toBe("");
    expect(customersOf(db)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Draft lifecycle
// ---------------------------------------------------------------------------

describe("TransactionService.submit — lifecycle", () => {
  test("removes the draft after a successful submit", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [makeMethod()]);
        const result = yield* Effect.either(tx.submit(id, { cashier: "Kasir" }));
        const drafts = yield* tx.get.drafts("incoming");
        return { result, drafts };
      }).pipe(Effect.provide(transactionLayer)),
    );
    expect(outcome.result._tag).toBe("Right");
    expect(outcome.drafts).toEqual([]);
    expect(count(db, "records")).toBe(1);
  });

  test("keeps the draft and stock when the record writer rejects it", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [
          makeLine({ listingId: null, name: "Budi", code: "DUP", price: 1000, qty: 1 }),
          makeLine({ listingId: null, name: "Siti", code: "dup", price: 1000, qty: 1 }),
        ]);
        yield* tx.methods.set(id, [makeMethod(2000)]);
        const result = yield* Effect.either(tx.submit(id, { cashier: "Kasir" }));
        const kept = yield* tx.get.byId(id);
        yield* tx.delete.byId(id);
        return { result, kept };
      }).pipe(Effect.provide(transactionLayer)),
    );
    expectTransactionMessage(outcome.result, "lebih dari satu");
    expect(outcome.kept.listings).toHaveLength(2);
    expect(count(db, "records")).toBe(0);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 2, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 5, stock_capital: 2000 },
    ]);
  });

  test("keeps the draft when payment is short", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const kept = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [makeMethod(1000)]);
        const result = yield* Effect.either(tx.submit(id, { cashier: "Kasir" }));
        const draft = yield* tx.get.byId(id);
        yield* tx.delete.byId(id);
        return { result, draft };
      }).pipe(Effect.provide(transactionLayer)),
    );
    expectSubmitKind(kept.result, "payment");
    expect(kept.draft.listings).toHaveLength(1);
    expect(count(db, "records")).toBe(0);
  });

  test("moves tx images into the record and deletes the tx row", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    db.exec(`
      INSERT INTO tx_records (
        tx_record_id, tx_record_order, tx_record_flag, tx_record_title, tx_record_mode
      ) VALUES ('d1', 0, 0, 'Kopi', 'incoming');
      INSERT INTO tx_listings (
        tx_listing_id, tx_record_id, listing_id, tx_listing_name,
        tx_listing_price, tx_listing_unit, tx_listing_qty
      ) VALUES ('tl1', 'd1', 'l1', 'Kopi', 10000, 1, 4);
      INSERT INTO tx_methods (tx_method_id, tx_record_id, method_id, tx_method_value)
        VALUES ('tm1', 'd1', 'cash', 40000);
      INSERT INTO tx_images (tx_image_id, tx_image_order, tx_image_name, tx_image_mime, tx_record_id)
        VALUES ('ti1', 0, 'photo.png', 'image/png', 'd1');
    `);
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        return yield* Effect.either(tx.submit("d1", { cashier: "Kasir" }));
      }).pipe(Effect.provide(transactionLayer)),
    );
    const id = right(result);
    const images = db
      .query(
        `SELECT record_image_order, record_image_name, record_image_mime
         FROM record_images WHERE record_id = ?`,
      )
      .all(id);
    expect(images).toEqual([
      { record_image_order: 0, record_image_name: "photo.png", record_image_mime: "image/png" },
    ]);
    expect(count(db, "tx_images")).toBe(0);
    expect(count(db, "tx_records")).toBe(0);
  });

  test("restores the record's images when a submit is cancelled", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    db.exec(`
      INSERT INTO tx_records (
        tx_record_id, tx_record_order, tx_record_flag, tx_record_title, tx_record_mode
      ) VALUES ('d1', 0, 0, 'Kopi', 'incoming');
      INSERT INTO tx_listings (
        tx_listing_id, tx_record_id, listing_id, tx_listing_name,
        tx_listing_price, tx_listing_unit, tx_listing_qty
      ) VALUES ('tl1', 'd1', 'l1', 'Kopi', 10000, 1, 4);
      INSERT INTO tx_methods (tx_method_id, tx_record_id, method_id, tx_method_value)
        VALUES ('tm1', 'd1', 'cash', 40000);
      INSERT INTO tx_images (tx_image_id, tx_image_order, tx_image_name, tx_image_mime, tx_record_id)
        VALUES ('ti1', 0, 'photo.png', 'image/png', 'd1');
    `);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const recordId = yield* tx.submit("d1", { cashier: "Kasir" });
        const draftId = yield* tx.unsubmit(recordId);
        const draft = yield* tx.get.byId(draftId);
        return { recordId, draftId, draft };
      }).pipe(Effect.provide(transactionLayer)),
    );
    expect(outcome.draft.images).toEqual([
      { id: expect.any(String), order: 0, name: "photo.png", mime: "image/png" },
    ]);
    expect(
      db.query("SELECT tx_image_name FROM tx_images WHERE tx_record_id = ?").get(outcome.draftId),
    ).toEqual({ tx_image_name: "photo.png" });
    expect(
      (db.query("SELECT record_deleted_at FROM records WHERE record_id = ?").get(outcome.recordId) as {
        record_deleted_at: number | null;
      }).record_deleted_at,
    ).not.toBeNull();
  });

  test("settles a submitted credit with its zero method row", async () => {
    const { db, transactionLayer, recordLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const record = yield* RecordService;
        const id = yield* tx.add.new("outcoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [
          makeMethod(10000),
          makeMethod(30000, "qris"),
        ]);
        const recordId = yield* tx.submit(id, { cashier: "Kasir", credit: true });
        yield* record.set.payCredit(recordId, { pay: 40000, rounding: 0 });
        return yield* record.get.byId(recordId);
      }).pipe(Effect.provide(Layer.merge(transactionLayer, recordLayer))),
    );
    expect(outcome.paidAt).not.toBeNull();
    expect(outcome.creditAt).not.toBeNull();
    expect(outcome.pay).toBe(40000);
    expect(outcome.methods).toHaveLength(2);
    expect(outcome.methods.map((method) => method.pay)).toEqual([40000, 0]);
  });

  test("still commits when the post-commit product refresh fails", async () => {
    const { db, layer } = makeTestDatabase();
    seed(db);
    const failingProduct = Layer.succeed(
      ProductService,
      {
        refresh: () => Effect.fail(new ProductError({ message: "refresh failed" })),
        refreshMany: () => Effect.fail(new ProductError({ message: "refresh failed" })),
      } as unknown as Context.Tag.Service<typeof ProductService>,
    );
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(layer, activityOver(layer))),
      Layer.provide(failingProduct),
    );
    const transactionLayer = TransactionLive.pipe(
      Layer.provide(layer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(layer))),
    );
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [makeMethod()]);
        return yield* Effect.either(tx.submit(id, { cashier: "Kasir" }));
      }).pipe(Effect.provide(transactionLayer)),
    );
    expect(result._tag).toBe("Right");
    expect(count(db, "records")).toBe(1);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 3, stock_capital: 2000 },
    ]);
  });

  test("a commit re-reads only the products its lines touched", async () => {
    const { db, layer } = makeTestDatabase();
    seed(db);
    const fullReads: string[] = [];
    const boundedReads: string[][] = [];
    const recordingProduct = Layer.succeed(
      ProductService,
      {
        refresh: () =>
          Effect.sync(() => {
            fullReads.push("all");
          }),
        refreshMany: (ids: string[]) =>
          Effect.sync(() => {
            boundedReads.push(ids);
          }),
      } as unknown as Context.Tag.Service<typeof ProductService>,
    );
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(layer, activityOver(layer))),
      Layer.provide(recordingProduct),
    );
    const transactionLayer = TransactionLive.pipe(
      Layer.provide(layer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(layer))),
    );
    const recordId = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [makeMethod()]);
        return yield* tx.submit(id, { cashier: "Kasir" });
      }).pipe(Effect.provide(transactionLayer)),
    );
    expect(recordId).toEqual(expect.any(String));
    // One product on the sale: one product re-read, not the whole catalogue.
    expect(boundedReads).toEqual([["p1"]]);
    expect(fullReads).toHaveLength(0);
  });

  test("a purchase re-reads the product it stocked, and only that one", async () => {
    const { db, layer } = makeTestDatabase();
    seed(db);
    const boundedReads: string[][] = [];
    const recordingProduct = Layer.succeed(
      ProductService,
      {
        refresh: () => Effect.sync(() => undefined),
        refreshMany: (ids: string[]) =>
          Effect.sync(() => {
            boundedReads.push(ids);
          }),
      } as unknown as Context.Tag.Service<typeof ProductService>,
    );
    const recordLayer = RecordLive.pipe(
      Layer.provide(Layer.mergeAll(layer, activityOver(layer))),
      Layer.provide(recordingProduct),
    );
    const transactionLayer = TransactionLive.pipe(
      Layer.provide(layer),
      Layer.provide(recordLayer),
      Layer.provide(ImageLive.pipe(Layer.provide(layer))),
    );

    await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("outcoming");
        yield* tx.listings.set(id, [makeLine({ price: 15_000, qty: 3 })]);
        yield* tx.methods.set(id, [makeMethod(45_000)]);
        yield* tx.submit(id, { cashier: "Kasir" });
      }).pipe(Effect.provide(transactionLayer)),
    );

    // A purchase creates a lot instead of draining one; it is still the same
    // product that has to be re-read, and still only that product.
    expect(boundedReads).toEqual([["p1"]]);
  });

  test("a second submit of the same draft fails because the first removed it", async () => {
    const { db, result, second } = await submit({ secondSubmit: true });
    expect(result._tag).toBe("Right");
    expect(second).not.toBeNull();
    if (second !== null) expectSubmitKind(second, "empty");
    expect(count(db, "records")).toBe(1);
  });

  test("leaves another open draft alone", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const keep = yield* tx.add.new("incoming");
        const submitId = yield* tx.add.new("incoming");
        yield* tx.listings.set(submitId, [makeLine()]);
        yield* tx.methods.set(submitId, [makeMethod()]);
        const result = yield* Effect.either(tx.submit(submitId, { cashier: "Kasir" }));
        const drafts = yield* tx.get.drafts("incoming");
        yield* tx.delete.byId(keep);
        return { result, drafts };
      }).pipe(Effect.provide(transactionLayer)),
    );
    expect(outcome.result._tag).toBe("Right");
    expect(outcome.drafts.map((draft) => draft.id)).toHaveLength(1);
    expect(count(db, "records")).toBe(1);
  });

  test("leaves a stored draft parked while another cart submits", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const storedId = yield* tx.add.new("incoming");
        yield* tx.set.store(storedId);
        const submitId = yield* tx.add.new("incoming");
        yield* tx.listings.set(submitId, [makeLine()]);
        yield* tx.methods.set(submitId, [makeMethod()]);
        const result = yield* Effect.either(tx.submit(submitId, { cashier: "Kasir" }));
        const drafts = yield* tx.get.drafts("incoming");
        yield* tx.delete.byId(storedId);
        return { result, drafts };
      }).pipe(Effect.provide(transactionLayer)),
    );
    expect(outcome.result._tag).toBe("Right");
    expect(outcome.drafts).toHaveLength(1);
    expect(outcome.drafts[0].id).toBeDefined();
    expect(count(db, "records")).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Dual extras: the sale and its outcoming twin
// ---------------------------------------------------------------------------

describe("TransactionService.submit — dual extras", () => {
  test("books a dual extra as an extras-only outcoming twin", async () => {
    const { db, result } = await submit({
      extras: [makeDual("number", 5000, "Ongkir")],
      methods: [makeMethod(45000)],
      note: "pagi",
    });
    const saleId = right(result);

    expect(count(db, "records")).toBe(2);
    const twin = pairOf(db, saleId);
    expect(twin.record_mode).toBe("outcoming");
    expect(twin.record_flag).toBe(RECORD_FLAG_ADJUSTMENT);
    expect(twin.record_pay).toBe(5000);
    expect(twin.record_sub_total).toBe(5000);
    expect(twin.record_total).toBe(5000);
    expect(twin.record_rounding).toBe(0);
    expect(twin.record_credit_at).toBeNull();
    expect(twin.record_paid_at).not.toBeNull();
    expect(twin.record_note).toBe("pagi");
    expect(twin.record_cashier).toBe("Kasir");
    // Both directions, so either half can find the other.
    expect(twinRowOf(db, twin.record_id).record_pair_id).toBe(saleId);

    // The twin is the dual charge and nothing else: no goods, no stock, one
    // cash payment for the same amount.
    expect(portionsOf(db, twin.record_id)).toEqual([]);
    expect(eventsOf(db, twin.record_id)).toEqual([]);
    expect(flaggedExtrasOf(db, twin.record_id)).toEqual([
      { name: "Ongkir", value: 5000, eff: 5000, kind: "number", flag: DUAL_FLAG },
    ]);
    // Settled in cash, against the till's own cash method — not whatever the
    // sale itself was paid with.
    expect(methodsOf(db, twin.record_id)).toEqual([
      { method_id: METHOD_BASE_ID.cash, record_method_pay: 5000 },
    ]);
  });

  test("keeps the sale's own record, extras and stock movement intact", async () => {
    const { db, result } = await submit({
      extras: [makeDual("number", 5000, "Ongkir")],
      methods: [makeMethod(45000)],
    });
    const saleId = right(result);

    expect(twinRowOf(db, saleId).record_mode).toBe("incoming");
    expect(twinRowOf(db, saleId).record_total).toBe(45000);
    expect(twinRowOf(db, saleId).record_pay).toBe(45000);
    // The dual charge stays on the sale; the twin duplicates it, it does not
    // move it off the sale.
    expect(flaggedExtrasOf(db, saleId)).toEqual([
      { name: "Ongkir", value: 5000, eff: 5000, kind: "number", flag: DUAL_FLAG },
    ]);
    expect(methodsOf(db, saleId)).toEqual([{ method_id: "cash", record_method_pay: 45000 }]);
    // Only the sale moved stock.
    expect(portionsOf(db, saleId)).toHaveLength(2);
    expect(stocksOf(db)).toEqual([
      { stock_id: "s1", stock_value: 0, stock_capital: 1000 },
      { stock_id: "s2", stock_value: 3, stock_capital: 2000 },
    ]);
  });

  test("carries a percent dual extra's rupiah, not a recomputed zero", async () => {
    // 10% of the 40.000 subtotal. On a record with no listings the percentage
    // would work out to 0, so the twin stores the amount the sale charged.
    const { db, result } = await submit({
      extras: [makeDual("percent", 10, "Servis")],
      methods: [makeMethod(44000)],
    });
    const twin = pairOf(db, right(result));

    expect(twin.record_total).toBe(4000);
    expect(flaggedExtrasOf(db, twin.record_id)).toEqual([
      { name: "Servis", value: 10, eff: 4000, kind: "percent", flag: DUAL_FLAG },
    ]);
  });

  test("puts only the dual extras on the twin", async () => {
    const { db, result } = await submit({
      extras: [makeExtra("number", 1000, "Plastik"), makeDual("number", 5000, "Ongkir")],
      methods: [makeMethod(46000)],
    });
    const twin = pairOf(db, right(result));

    expect(twin.record_total).toBe(5000);
    expect(flaggedExtrasOf(db, twin.record_id).map((extra) => extra.name)).toEqual(["Ongkir"]);
    expect(flaggedExtrasOf(db, right(result)).map((extra) => extra.name)).toEqual([
      "Plastik",
      "Ongkir",
    ]);
  });

  test("writes no twin for an ordinary sale", async () => {
    const { db, result } = await submit({
      extras: [makeExtra("number", 5000, "Ongkir")],
      methods: [makeMethod(45000)],
    });

    expect(count(db, "records")).toBe(1);
    expect(twinRowOf(db, right(result)).record_pair_id).toBeNull();
  });

  test("writes no twin for a dual extra worth nothing", async () => {
    const { db, result } = await submit({ extras: [makeDual("number", 0, "Nol")] });

    expect(count(db, "records")).toBe(1);
    expect(twinRowOf(db, right(result)).record_pair_id).toBeNull();
  });

  test("writes no twin when the dual extras do not add up to a positive amount", async () => {
    // A negative dual is a deduction, not a purchase: there is no rule for an
    // outcoming record whose total is negative, so the twin is dropped and the
    // sale is kept.
    const { db, result } = await submit({
      extras: [makeDual("number", -5000, "Potongan")],
      methods: [makeMethod(35000)],
    });

    expect(count(db, "records")).toBe(1);
    expect(flaggedExtrasOf(db, right(result)).map((extra) => extra.name)).toEqual(["Potongan"]);
  });

  test("writes no twin for a purchase, whatever its extras say", async () => {
    // A purchase is already the outcoming side; a twin would book the same
    // money twice with nothing on either side to tell them apart.
    const { db, result } = await submit({
      mode: "outcoming",
      extras: [makeDual("number", 5000, "Ongkir")],
      methods: [makeMethod(45000)],
      supplierName: "Toko Sumber",
    });

    expect(count(db, "records")).toBe(1);
    expect(twinRowOf(db, right(result)).record_mode).toBe("outcoming");
    expect(twinRowOf(db, right(result)).record_pair_id).toBeNull();
  });

  test("removes the twin when the sale is undone, and restores dual on the cart", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.extras.set(id, [makeDual("number", 5000, "Ongkir")]);
        yield* tx.methods.set(id, [makeMethod(45000)]);
        const saleId = yield* tx.submit(id, { cashier: "Kasir" });
        const twinId = twinRowOf(db, saleId).record_pair_id ?? "";
        const draftId = yield* tx.unsubmit(saleId);
        const draft = yield* tx.get.byId(draftId);
        yield* tx.delete.byId(draftId);
        return { saleId, twinId, draft };
      }).pipe(Effect.provide(transactionLayer)),
    );

    // Both halves are void, so the refunded sale leaves no stray expense behind.
    expect(twinRowOf(db, outcome.saleId).record_deleted_at).not.toBeNull();
    expect(twinRowOf(db, outcome.twinId).record_deleted_at).not.toBeNull();
    // The rebuilt cart knows the charge is dual, so re-submitting books a twin
    // again instead of silently losing it.
    expect(outcome.draft.extras).toHaveLength(1);
    expect(outcome.draft.extras[0].flag & DUAL_FLAG).toBe(DUAL_FLAG);
  });
});

// ---------------------------------------------------------------------------
// add.fromRecord: a saved record, copied back into a cart
// ---------------------------------------------------------------------------

describe("TransactionService.add.fromRecord", () => {
  test("rebuilds the record as a cart without touching the record", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        // 40.000 of goods rounded up by 500.
        yield* tx.methods.set(id, [makeMethod(40500)]);
        yield* tx.set.note(id, "kopi pagi");
        yield* tx.set.fix(id, 2);
        yield* tx.set.rounding(id, 500);
        const recordId = yield* tx.submit(id, { cashier: "Kasir" });
        const events = count(db, "product_events");
        const draftId = yield* tx.add.fromRecord(recordId);
        return { recordId, draftId, events, draft: yield* tx.get.byId(draftId) };
      }).pipe(Effect.provide(transactionLayer)),
    );

    expect(outcome.draftId).not.toBe(outcome.recordId);
    expect(outcome.draft).toMatchObject({
      mode: "incoming",
      note: "kopi pagi",
      fix: 2,
      rounding: 500,
      flag: 0,
      title: "Kopi",
    });
    expect(outcome.draft.listings).toHaveLength(1);
    expect(outcome.draft.listings[0]).toMatchObject({
      listingId: "l1",
      name: "Kopi",
      unit: 1,
      price: 10000,
      qty: 4,
    });
    expect(outcome.draft.methods.map((method) => [method.methodId, method.value])).toEqual([
      ["cash", 40500],
    ]);

    // The point of the copy: history is untouched. The record is still current,
    // and no second stock movement was written for it.
    expect(count(db, "records")).toBe(1);
    expect(
      (db.query("SELECT record_deleted_at FROM records WHERE record_id = ?").get(outcome.recordId) as {
        record_deleted_at: number | null;
      }).record_deleted_at,
    ).toBeNull();
    expect(count(db, "product_events")).toBe(outcome.events);
  });

  test("seeds a blank discount row for a record listing that had none", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        // A line with no discounts at all: the record stores no discount rows.
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [makeMethod(40000)]);
        const recordId = yield* tx.submit(id, { cashier: "Kasir" });
        const draftId = yield* tx.add.fromRecord(recordId);
        return yield* tx.get.byId(draftId);
      }).pipe(Effect.provide(transactionLayer)),
    );

    // The cart's discount editor always keeps one blank trailing row; without
    // it the dialog opens with an empty grid no new discount can be typed
    // into (regression: a record turned back into a transaction).
    expect(outcome.listings).toHaveLength(1);
    expect(outcome.listings[0]!.discounts).toHaveLength(1);
    expect(outcome.listings[0]!.discounts[0]).toMatchObject({
      value: 0,
      kind: "percent",
      eff: 0,
    });
  });

  test("replaces an existing empty cart on the target screen instead of adding a tab", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [makeLine()]);
        yield* tx.methods.set(id, [makeMethod(40000)]);
        const recordId = yield* tx.submit(id, { cashier: "Kasir" });
        const blankId = yield* tx.add.new("incoming");
        const draftId = yield* tx.add.fromRecord(recordId);
        return { blankId, draftId, drafts: yield* tx.get.drafts("incoming") };
      }).pipe(Effect.provide(transactionLayer)),
    );

    expect(outcome.draftId).toBe(outcome.blankId);
    expect(outcome.drafts).toHaveLength(1);
    expect(outcome.drafts[0]?.id).toBe(outcome.blankId);
    expect(outcome.drafts[0]?.listings).toHaveLength(1);
    expect(count(db, "tx_records")).toBe(1);
  });

  test("rings the goods up at the record's price, not the catalogue's", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    // A second product sold by the carton: 2 pcs per unit, 10.000 a carton.
    db.exec(`
      INSERT INTO products (product_id, product_name, product_note, product_updated_at)
        VALUES ('p2', 'Paket', '', 1);
      INSERT INTO listings (
        listing_id, product_id, listing_name, listing_price, listing_unit,
        listing_kind, listing_updated_at
      ) VALUES ('l2', 'p2', 'Paket', 10000, 2, 'retail', 1);
      INSERT INTO stocks (
        stock_id, product_id, stock_value, stock_capital, stock_created_at, stock_updated_at
      ) VALUES ('z1', 'p2', 10, 4000, 1, 1);
    `);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const id = yield* tx.add.new("incoming");
        yield* tx.listings.set(id, [
          makeLine({ price: 9000, qty: 2 }),
          makeLine({ listingId: "l2", name: "Paket", price: 10000, qty: 2, unit: 2 }),
        ]);
        yield* tx.methods.set(id, [makeMethod(38000)]);
        const recordId = yield* tx.submit(id, { cashier: "Kasir" });
        // The catalogue moves on after the sale: a new price and a rename.
        db.exec(`
          UPDATE listings SET listing_price = 12000, listing_name = 'Kopi Susu'
            WHERE listing_id = 'l1';
          UPDATE listings SET listing_price = 30000 WHERE listing_id = 'l2';
        `);
        const draftId = yield* tx.add.fromRecord(recordId);
        return { draftId, copied: yield* tx.get.drafts("incoming") };
      }).pipe(Effect.provide(transactionLayer)),
    );

    const copy = outcome.copied.find((draft) => draft.id === outcome.draftId);
    // A record is history: re-ringing it at today's price would turn a repeat
    // sale into a different sale. The unit factor still converts, because the
    // draft works in units and the record stores pcs.
    expect(copy?.listings.map((line) => [line.name, line.price, line.qty, line.unit])).toEqual([
      ["Kopi", 9000, 2, 1],
      ["Paket", 10000, 2, 2],
    ]);
    // Still linked, so re-submitting moves stock; the catalogue price is only
    // the undo target, not the line's price.
    expect(copy?.listings.map((line) => line.listingId)).toEqual(["l1", "l2"]);
    expect(copy?.listings[1].base?.price).toBe(30000);
  });

  test("copies one record twice, keeping each cart's own rows", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    db.exec(`
      INSERT INTO tx_records (
        tx_record_id, tx_record_order, tx_record_flag, tx_record_title, tx_record_mode
      ) VALUES ('d1', 0, 0, 'Kopi', 'incoming');
      INSERT INTO tx_listings (
        tx_listing_id, tx_record_id, listing_id, tx_listing_name,
        tx_listing_price, tx_listing_unit, tx_listing_qty
      ) VALUES ('tl1', 'd1', 'l1', 'Kopi', 10000, 1, 4);
      INSERT INTO tx_methods (tx_method_id, tx_record_id, method_id, tx_method_value)
        VALUES ('tm1', 'd1', 'cash', 40000);
      INSERT INTO tx_images (tx_image_id, tx_image_order, tx_image_name, tx_image_mime, tx_record_id)
        VALUES ('ti1', 0, 'photo.png', 'image/png', 'd1');
    `);
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        const recordId = yield* tx.submit("d1", { cashier: "Kasir" });
        const first = yield* tx.add.fromRecord(recordId);
        const second = yield* tx.add.fromRecord(recordId);
        return { first, second, drafts: yield* tx.get.drafts("incoming") };
      }).pipe(Effect.provide(transactionLayer)),
    );

    // The second copy would collide on `tx_image_id` if it reused the record's
    // row ids, so this is the regression the fresh ids are there for.
    expect(outcome.first).not.toBe(outcome.second);
    expect(count(db, "tx_records")).toBe(2);
    expect(count(db, "tx_images")).toBe(2);
    expect(outcome.drafts).toHaveLength(2);
    for (const draft of outcome.drafts) {
      expect(draft.images).toEqual([
        { id: expect.any(String), order: 0, name: "photo.png", mime: "image/png" },
      ]);
    }
  });

  test("reports a missing record instead of opening an empty cart", async () => {
    const { db, transactionLayer } = setup();
    seed(db);
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const tx = yield* TransactionService;
        return yield* Effect.either(tx.add.fromRecord("nope"));
      }).pipe(Effect.provide(transactionLayer)),
    );

    expect(result._tag).toBe("Left");
    expect(count(db, "tx_records")).toBe(0);
  });
});
