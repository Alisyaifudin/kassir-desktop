import { Effect, Layer, SubscriptionRef } from "effect";
import Decimal from "decimal.js";
import {
  RECORD_FLAG_ADJUSTMENT,
  RecordError,
  RecordService,
  type DebtRecord,
  type Discount,
  type DiscountKind,
  type ListingHistoryEntry,
  type ListingHistoryPage,
  type Record,
  type RecordExtra,
  type RecordFull,
  type RecordLineName,
  type RecordListing,
  type RecordMethod,
  type RecordMirrorInput,
  type RecordMode,
  type RecordSummary,
  type ValueKind,
} from ".";
import type { MethodKind } from "~/lib/constants";
import type { DbError, Statement } from "../db";
import { DatabaseService } from "../db";
import { NotFound } from "~/lib/effect-error";
import { ProductService } from "../product";
import { ActivityService, type ActivityInput } from "../activity";
import { releaseWith } from "../image/live";
import { roundToFix } from "./round";
import { insertDiscounts, insertMethod, insertPortion, insertRecordStatement } from "./sql/insert";
import { catalogueStatements, type CatalogueLink } from "./sql/catalogue";
import {
  archivedEventStatement,
  consumeStatements,
  depleteLots,
  drainStatements,
  receiveAtCapital,
  receivePortion,
  touchProduct,
  type StockLot,
} from "../product/stock-sql";
import { rebuildStockStatements } from "../sync/sql";
import { generateId } from "~/lib/random";
import { isEmptyTransaction, roundMoney } from "~/lib/purchase";
import { allocateCapital } from "./capital";
import { validateRecordLine, validateRecordPortion } from "./validate-line";
import { captureSyncTrigger } from "../sync/trigger";
import { log } from "~/lib/log";
import { rupiah } from "~/lib/record-money";

type SummaryRow = {
  mode: RecordMode;
  count: number;
  total: number;
};

type DebtRow = {
  record_id: string;
  record_credit_at: number;
  record_customer_name: string;
  record_note: string;
  record_fix: number;
  record_total: number;
};

type RecordRow = {
  record_id: string;
  record_created_at: number;
  record_paid_at: number | null;
  record_rounding: number;
  record_credit_at: number | null;
  record_cashier: string;
  record_mode: RecordMode;
  record_pay: number;
  record_note: string;
  record_fix: number;
  record_customer_name: string;
  record_customer_phone: string;
  record_supplier_id: string | null;
  record_supplier_name: string;
  record_sub_total: number;
  record_total: number;
  record_updated_at: number;
  record_sync_at: number | null;
  record_deleted_at: number | null;
  record_pair_id: string | null;
};

type MethodRow = {
  record_method_id: string;
  record_id: string;
  method_id: string;
  record_method_pay: number;
  method_internal_name: string | null;
  method_public_name: string | null;
  method_kind: MethodKind;
};

type ListingHistoryRow = {
  record_id: string;
  record_paid_at: number;
  record_mode: RecordMode;
  record_listing_id: string;
  record_listing_name: string;
  record_listing_price: number;
  record_listing_qty: number;
  total_count: number;
};

type LineNameRow = {
  record_id: string;
  kind: "listing" | "extra";
  name: string;
};

type ListingRow = {
  record_listing_id: string;
  record_listing_group_id: string;
  product_event_id: string | null;
  stock_id: string | null;
  product_id: string | null;
  record_listing_name: string;
  record_listing_kind: string;
  record_listing_unit: number;
  record_listing_price: number;
  record_listing_qty: number;
  record_listing_capital: number;
  record_listing_total: number;
  /**
   * The joined journal row, when the portion points at one. `created_at` is the
   * sentinel: it is NOT NULL on `product_events`, so a null here means the LEFT
   * JOIN found nothing.
   */
  product_event_created_at: number | null;
  product_event_value: number | null;
  product_event_capital: number | null;
  product_event_note: string | null;
};

type DiscountRow = {
  discount_id: string;
  discount_group_id: string;
  record_listing_group_id: string;
  discount_kind: DiscountKind;
  discount_value: number;
  discount_eff: number;
};

type ExtraRow = {
  record_extra_id: string;
  record_extra_name: string;
  record_extra_value: number;
  record_extra_eff: number;
  record_extra_kind: ValueKind;
  record_extra_flag: number;
};

type MoveRow = {
  record_listing_name: string;
  record_listing_qty: number;
  record_listing_capital: number;
  product_id: string;
  listing_unit: number;
};

type LotRow = {
  stock_id: string;
  stock_value: number;
  stock_capital: number;
};

type CustomerRow = {
  customer_name: string;
  customer_phone: string;
};

type SupplierRow = {
  supplier_id: string;
  supplier_name: string;
};

type ListingLinkRow = {
  listing_id: string;
  product_id: string;
  listing_unit: number;
};

type CatalogueLinkRow = ListingLinkRow & {
  listing_name: string;
  listing_price: number;
  siblings: number;
};

function insertProductRow(productId: string, name: string, now: number): Statement {
  return {
    sql: `INSERT INTO products (
        product_id, product_name, product_note, product_updated_at, product_sync_at
      ) VALUES ($1, $2, '', $3, NULL)`,
    bindings: [productId, name, now],
  };
}

function insertListingRow(
  listingId: string,
  productId: string,
  input: { name: string; price: number; unit: number; kind: string; code: string | null },
  now: number,
): Statement {
  return {
    sql: `INSERT INTO listings (
        listing_id, product_id, listing_name, listing_price, listing_unit,
        listing_kind, listing_code, listing_updated_at, listing_sync_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL)`,
    bindings: [
      listingId,
      productId,
      input.name,
      input.price,
      input.unit,
      input.kind,
      input.code,
      now,
    ],
  };
}

type TouchedLot = {
  stockId: string;
  productId: string;
  /** The lot as its surviving journal leaves it; null when nothing survives. */
  restored: { value: number; capital: number } | null;
  /** The lot's own row, which is the truth when the journal says nothing. */
  current: { value: number; capital: number };
  /** What this record did to the lot — a positive delta is what created it. */
  delta: number;
};

// Records are a queried domain: ~64k rows, always read by range, so they get
// query Effects plus a `revision` counter instead of a full-list `SubscriptionRef`.
// `ROUND(…, record_fix)` reproduces the per-record precision the legacy
// `count.total` applied before summing.
const RECORD_DATE = "COALESCE(record_paid_at, record_credit_at, record_created_at)";

const SELECT_SUMMARY = `
  SELECT
    record_mode AS mode,
    COUNT(*) AS count,
    SUM(ROUND(record_total + record_rounding, record_fix)) AS total
  FROM records
  WHERE record_deleted_at IS NULL
    AND ${RECORD_DATE} >= $1 AND ${RECORD_DATE} < $2
  GROUP BY record_mode`;

const RECORD_COLUMNS = `
  record_id, record_created_at, record_paid_at, record_rounding, record_credit_at,
  record_cashier, record_mode, record_pay, record_note, record_fix,
  record_customer_name, record_customer_phone, record_supplier_id,
  record_supplier_name, record_sub_total, record_total, record_updated_at,
  record_sync_at, record_deleted_at, record_pair_id`;

// `record_listings` has no ordering column; SQLite's implicit rowid order is
// insertion order, which is what a receipt wants. A line is stored as one row
// per lot portion; the read model regroups them by `record_listing_group_id`.
const SELECT_LISTINGS = `
  SELECT
    rl.record_listing_id, rl.record_listing_group_id, rl.product_event_id,
    pe.stock_id,
    rl.product_id, rl.record_listing_name, rl.record_listing_kind,
    rl.record_listing_unit, rl.record_listing_price, rl.record_listing_qty,
    rl.record_listing_capital, rl.record_listing_total,
    pe.product_event_created_at, pe.product_event_value,
    pe.product_event_capital, pe.product_event_note
  FROM record_listings rl
  LEFT JOIN product_events pe ON pe.product_event_id = rl.product_event_id
  WHERE rl.record_id = $1
  ORDER BY rl.rowid ASC`;

const SELECT_DISCOUNTS = `
  SELECT d.discount_id, d.discount_group_id, rl.record_listing_group_id,
         d.discount_kind, d.discount_value, d.discount_eff
  FROM discounts d
  JOIN record_listings rl ON rl.record_listing_id = d.record_listing_id
  WHERE rl.record_id = $1`;

const SELECT_EXTRAS = `
  SELECT
    record_extra_id, record_extra_name, record_extra_value, record_extra_eff,
    record_extra_kind, record_extra_flag
  FROM record_extras
  WHERE record_id = $1`;

// The four aggregate children a mode flip copies under keys of its own. Only the
// business columns: the new rows get fresh primary keys, so the old ones are not
// read (and must not be reused — see `mode`).
const SELECT_METHOD_ROWS = `
  SELECT record_method_id, method_id, record_method_pay
  FROM record_methods
  WHERE record_id = $1
  ORDER BY rowid`;

const SELECT_IMAGE_ROWS = `
  SELECT record_image_order, record_image_name, record_image_mime
  FROM record_images
  WHERE record_id = $1
  ORDER BY record_image_order, rowid`;

const SELECT_DISCOUNT_ROWS = `
  SELECT d.discount_group_id, d.record_listing_id, d.discount_kind,
         d.discount_value, d.discount_eff
  FROM discounts d
  JOIN record_listings rl ON rl.record_listing_id = d.record_listing_id
  WHERE rl.record_id = $1
  ORDER BY d.rowid`;

// The journal rows a record owns: what it moved, which lot, and by how much.
const SELECT_LINKED_EVENTS = `
  SELECT product_id, stock_id, product_event_value, product_event_capital
  FROM product_events
  WHERE record_id = $1 AND product_event_deleted_at IS NULL
  ORDER BY product_event_created_at ASC, product_event_id ASC`;

const SELECT_METHODS_FOR = (placeholders: string) => `
  SELECT
    rm.record_method_id, rm.record_id, rm.method_id, rm.record_method_pay,
    m.method_internal_name, m.method_public_name, m.method_kind
  FROM record_methods rm
  JOIN methods m ON m.method_id = rm.method_id
  WHERE rm.record_id IN (${placeholders})
  ORDER BY rm.rowid`;

// `COUNT(*) OVER ()` counts the whole match set before LIMIT trims the page, so a
// single query answers both "here are the first N" and "there are M of them".
// Without it the page would have to re-ask for the count on every fetch.
const SELECT_LISTING_HISTORY = `
  SELECT
    r.record_id,
    COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) AS record_paid_at,
    r.record_mode,
    rl.record_listing_id, rl.record_listing_name, rl.record_listing_price,
    rl.record_listing_qty,
    COUNT(*) OVER () AS total_count
  FROM record_listings rl
  JOIN records r ON r.record_id = rl.record_id
  WHERE r.record_deleted_at IS NULL
    AND COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) >= $1
    AND COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) < $2
    AND r.record_mode = $3
    AND rl.record_listing_name LIKE $4 ESCAPE '\\'
  ORDER BY COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) DESC
  LIMIT $5`;

// Every searchable name on the day's records, listings and extras in one read.
// The outer ORDER BY is deterministic so ranking ties keep the same day order.
const SELECT_LINE_NAMES = `
  SELECT record_id, kind, name FROM (
    SELECT
      rl.record_id AS record_id,
      'listing' AS kind,
      rl.record_listing_name AS name,
      COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) AS record_date
    FROM record_listings rl
    JOIN records r ON r.record_id = rl.record_id
    WHERE r.record_deleted_at IS NULL
      AND COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) >= $1
      AND COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) < $2
    UNION ALL
    SELECT
      re.record_id AS record_id,
      'extra' AS kind,
      re.record_extra_name AS name,
      COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) AS record_date
    FROM record_extras re
    JOIN records r ON r.record_id = re.record_id
    WHERE r.record_deleted_at IS NULL
      AND COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) >= $1
      AND COALESCE(r.record_paid_at, r.record_credit_at, r.record_created_at) < $2
  )
  ORDER BY record_date DESC, record_id ASC, kind ASC, name ASC`;

function dbErrorToRecordError(error: DbError): RecordError {
  return new RecordError({ message: error.message });
}

/**
 * The readable snapshot the activity log shows for a record. Convention:
 * `Penjualan Rp 45.000` (incoming), `Pembelian Rp 45.000` (outcoming), or
 * `Penyesuaian Rp 5.000` for a flagged adjustment. Total is rounded with the
 * record's own `fix`, so the label agrees with the receipt and the detail pane.
 */
function recordLabel(
  mode: RecordMode,
  total: number,
  fix: number,
  adjustment = false,
): string {
  const kind = adjustment ? "Penyesuaian" : mode === "incoming" ? "Penjualan" : "Pembelian";
  return `${kind} ${rupiah(total, fix).replace(/^(-?)Rp/, "$1Rp ")}`;
}

function recordGrandTotal(row: {
  record_total: number;
  record_rounding: number;
  record_fix: number;
}): number {
  return roundToFix(row.record_total + row.record_rounding, row.record_fix);
}

function rowToMethod(row: MethodRow): RecordMethod {
  return {
    id: row.record_method_id,
    methodId: row.method_id,
    pay: row.record_method_pay,
    name: row.method_internal_name,
    publicName: row.method_public_name,
    kind: row.method_kind,
  };
}

function rowToRecord(row: RecordRow, methods: RecordMethod[]): Record {
  // Pay and the grand total are the fix-rounded figures the cashier saw; the
  // change is taken between them, so it cannot disagree with the receipt.
  const grandTotal = roundToFix(row.record_total + row.record_rounding, row.record_fix);
  return {
    id: row.record_id,
    createdAt: row.record_created_at,
    date: row.record_paid_at ?? row.record_credit_at ?? row.record_created_at,
    paidAt: row.record_paid_at,
    creditAt: row.record_credit_at,
    rounding: row.record_rounding,
    isCredit: row.record_paid_at === null && row.record_credit_at !== null,
    cashier: row.record_cashier,
    mode: row.record_mode,
    pay: row.record_pay,
    note: row.record_note,
    fix: row.record_fix,
    customer: { name: row.record_customer_name, phone: row.record_customer_phone },
    supplier: {
      id: row.record_supplier_id,
      name: row.record_supplier_name,
    },
    subTotal: roundToFix(row.record_sub_total, row.record_fix),
    total: roundToFix(row.record_total, row.record_fix),
    grandTotal,
    change: roundToFix(row.record_pay - grandTotal, row.record_fix),
    methods,
    updatedAt: row.record_updated_at,
    syncAt: row.record_sync_at,
    deletedAt: row.record_deleted_at,
    pairId: row.record_pair_id,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * The statements for a `dual` charge's twin: an extras-only `outcoming` record,
 * settled in cash, flagged `RECORD_FLAG_ADJUSTMENT` so the stock and profit
 * reads that assume "a record sold something" skip it, and linked to the sale
 * both ways through `record_pair_id`.
 *
 * Its only lines are the dual extras, so `sub_total`, `total` and `pay` are all
 * their sum — the extras carry the amount the sale actually charged, which is
 * why a `percent` dual keeps its rupiah on a record with no subtotal of its
 * own. No rounding, no customer, no supplier: the money is the whole fact.
 *
 * `null` when the twin would book nothing — no dual extra survived the
 * zero-filter, or the net came out zero or negative. A deduction-heavy set is
 * not a purchase, and the same rule `add.adjustment` enforces applies here: no
 * record is stored with a total of zero or less. The sale is unaffected; only
 * the twin is dropped.
 */
function mirrorStatements(
  mirror: RecordMirrorInput | undefined,
  recordId: string,
  now: number,
): Statement[] | null {
  if (mirror === undefined) return null;
  const extras = mirror.extras.filter((extra) => extra.eff !== 0);
  if (extras.length === 0) return null;
  const total = extras.reduce((sum, extra) => sum.plus(extra.eff), new Decimal(0));
  if (!total.gt(0)) return null;

  const mirrorId = generateId();
  const amount = total.toNumber();
  const statements: Statement[] = [
    insertRecordStatement(
      mirrorId,
      {
        createdAt: now,
        paidAt: now,
        creditAt: null,
        rounding: 0,
        cashier: mirror.cashier,
        mode: mirror.mode,
        pay: amount,
        note: mirror.note,
        fix: mirror.fix,
        customer: { name: "", phone: "" },
        supplier: { id: null, name: "" },
        subTotal: amount,
        total: amount,
        flag: RECORD_FLAG_ADJUSTMENT,
      },
      now,
    ),
  ];
  for (const extra of extras) {
    statements.push({
      sql: `INSERT INTO record_extras (
          record_extra_id, record_extra_name, record_id,
          record_extra_value, record_extra_eff, record_extra_kind,
          record_extra_flag
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      bindings: [
        generateId(),
        extra.name,
        mirrorId,
        extra.value,
        extra.eff,
        extra.kind,
        extra.flag,
      ],
    });
  }
  statements.push(insertMethod(mirrorId, mirror.methodId, amount));
  // The links go last, after both rows exist: a self-reference inserted with
  // the row would have nothing to point at yet while foreign_keys is on.
  statements.push(
    {
      sql: "UPDATE records SET record_pair_id = $1 WHERE record_id = $2",
      bindings: [mirrorId, recordId],
    },
    {
      sql: "UPDATE records SET record_pair_id = $1 WHERE record_id = $2",
      bindings: [recordId, mirrorId],
    },
  );
  return statements;
}

// The note a mode flip writes on the events that undo the old direction. It is
// what the product page shows beside the movement, so it says what happened
// rather than naming the mechanism.
const MIRROR_NOTE = "Ubah mode";

// The lines a delete has to compensate for: only those pointing at a catalog
// listing have stock behind them. `listing_unit` converts the line's qty into
// base pcs, which is the unit `stocks` counts in.
const SELECT_MOVES = `
  SELECT rl.record_listing_name, rl.record_listing_qty, rl.record_listing_capital,
         rl.product_id, rl.record_listing_unit AS listing_unit
  FROM record_listings rl
  WHERE rl.record_id = $1 AND rl.product_id IS NOT NULL`;

// A credit record is outstanding until it gets a paid_at, so this is the debt
// list. Legacy phrasing kept `record_total`, which is what is owed.
const SELECT_DEBT = `
  SELECT record_id, record_credit_at, record_customer_name, record_note, record_fix, record_total
  FROM records
  WHERE record_credit_at IS NOT NULL
    AND record_paid_at IS NULL
    AND record_deleted_at IS NULL
  ORDER BY record_credit_at DESC`;

const SELECT_LOTS = `
  SELECT stock_id, stock_value, stock_capital
  FROM stocks
  WHERE product_id = $1 AND stock_deleted_at IS NULL
  ORDER BY stock_created_at ASC, stock_id ASC`;

// The capital a lot is left with once this record's events are struck from the
// journal: the newest of the remaining ones. The lot's *value* is not replayed
// alongside it — see `touchedLots`.
const SELECT_SURVIVING_CAPITALS = `
  SELECT product_event_capital AS capital
  FROM product_events
  WHERE stock_id = $1 AND (record_id IS NULL OR record_id <> $2)
    AND product_event_deleted_at IS NULL
  ORDER BY product_event_created_at ASC, product_event_id ASC`;

// The lots a record moved, with the lot's own row alongside: a lot seeded before
// the journal reached it (the migration wrote `stocks` directly) has no events of
// its own to replay, and its row is then the only thing that knows its balance.
//
// Only a live event counts as the record's movement: a delete tombstones the rows
// it wrote, so a second attempt — or a device that pulled the tombstone before
// running its own delete — finds a delta of zero and moves nothing.
const SELECT_TOUCHED_LOTS = `
  SELECT DISTINCT pe.stock_id, pe.product_id, s.stock_value, s.stock_capital,
    (SELECT COALESCE(SUM(e.product_event_value), 0) FROM product_events e
      WHERE e.stock_id = pe.stock_id AND e.record_id = $1
        AND e.product_event_deleted_at IS NULL) AS record_delta
  FROM product_events pe
  JOIN stocks s ON s.stock_id = pe.stock_id AND s.stock_deleted_at IS NULL
  WHERE pe.record_id = $1 AND pe.product_event_deleted_at IS NULL`;

// Which products this record's movement is journaled against. A line whose
// product is missing from this set predates the journal and carries its movement
// baked into the aggregate instead — see `delete`.
const SELECT_JOURNALED_PRODUCTS = `
  SELECT DISTINCT product_id FROM product_events WHERE record_id = $1`;

// A catalog listing an imported line can still point at, with the product and
// the unit that turn its qty into pcs. A deleted listing links to nothing.
const SELECT_LISTING_LINK = `
  SELECT listing_id, product_id, listing_unit
  FROM listings
  WHERE listing_id = $1 AND listing_deleted_at IS NULL`;

/**
 * The same link, plus what the catalogue write-back needs: the stored name and
 * price to compare against, and how many live listings share the product (a
 * rename reaches `products.product_name` only when it is the product's only one).
 */
const SELECT_CATALOGUE_LINK = `
  SELECT
    l.listing_id, l.product_id, l.listing_name, l.listing_price, l.listing_unit,
    (SELECT COUNT(*) FROM listings
      WHERE product_id = l.product_id AND listing_deleted_at IS NULL) AS siblings
  FROM listings l
  WHERE l.listing_id = $1 AND l.listing_deleted_at IS NULL`;

/**
 * Groups the per-portion rows back into the lines the UI and receipt show.
 * `qty`/`total` sum, `capital` is qty-weighted, and the duplicated discounts are
 * merged by `discount_group_id`.
 */
function regroupListings(
  rows: ListingRow[],
  discountById: Map<string, Discount>,
  discountOrder: Map<string, string[]>,
): RecordListing[] {
  const groups = new Map<string, ListingRow[]>();
  const order: string[] = [];
  for (const row of rows) {
    const group = row.record_listing_group_id;
    const list = groups.get(group);
    if (list === undefined) {
      groups.set(group, [row]);
      order.push(group);
    } else {
      list.push(row);
    }
  }

  return order.map((id) => {
    const portions = groups.get(id) ?? [];
    const first = portions[0];
    let qty = 0;
    let total = 0;
    let capitalValue = 0;
    for (const portion of portions) {
      qty += portion.record_listing_qty;
      total += portion.record_listing_total;
      capitalValue += portion.record_listing_capital * portion.record_listing_qty;
    }
    const discountIds = discountOrder.get(id) ?? [];
    return {
      id,
      productId: portions.find((portion) => portion.product_id !== null)?.product_id ?? null,
      name: first.record_listing_name,
      kind: first.record_listing_kind,
      unit: first.record_listing_unit,
      price: first.record_listing_price,
      qty,
      capital: qty > 0 ? capitalValue / qty : first.record_listing_capital,
      total,
      discounts: discountIds.flatMap((discountId) => {
        const discount = discountById.get(discountId);
        return discount === undefined ? [] : [{ ...discount }];
      }),
      portions: portions.map((portion) => ({
        id: portion.record_listing_id,
        productEventId: portion.product_event_id,
        stockId: portion.stock_id,
        productId: portion.product_id,
        unit: portion.record_listing_unit,
        qty: portion.record_listing_qty,
        capital: portion.record_listing_capital,
        total: portion.record_listing_total,
        // The joined row, when there is one. `product_event_created_at` is the
        // sentinel because the journal column is NOT NULL.
        event:
          portion.product_event_id === null || portion.product_event_created_at === null
            ? null
            : {
                id: portion.product_event_id,
                createdAt: portion.product_event_created_at,
                value: portion.product_event_value ?? 0,
                capital: portion.product_event_capital ?? 0,
                note: portion.product_event_note ?? "",
              },
      })),
    };
  });
}

/**
 * One portion's share of its line's money, for splitting the line's discount
 * copies back across the portions an export restored.
 *
 * The share is by `total`, not by `qty`: a portion is a lot, and two lots of the
 * same line can differ in capital but not in price, so the money is what the
 * discount was taken off. A zero-total line (which the writer refuses anyway)
 * falls back to `1`, so no copy is silently written with zero value.
 */
function portionShare(lineTotal: number, portionTotal: number): number {
  return lineTotal === 0 ? 1 : portionTotal / lineTotal;
}

export const RecordLive = Layer.effect(
  RecordService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const notify = yield* captureSyncTrigger();
    // A voided sale stops owning its pictures (`refs.sql` joins `records`), so the
    // delete has to free them. Taken from the pool rather than the `ImageService`
    // tag for the same reason `product` does: this layer already holds the db, and
    // requiring the tag would thread an image dependency through every test.
    const images = releaseWith(db);
    const product = yield* ProductService;
    const activity = yield* ActivityService;

    // Bumped after every write so queried pages re-read. Seeded at 0 so a page
    // has a stable key before the first write.
    const revisionRef = yield* SubscriptionRef.make<number>(0);

    function methodsByRecord(
      recordIds: readonly string[],
    ): Effect.Effect<Map<string, RecordMethod[]>, RecordError> {
      if (recordIds.length === 0) {
        return Effect.succeed(new Map<string, RecordMethod[]>());
      }
      const placeholders = recordIds.map((_, index) => `$${index + 1}`).join(", ");
      return db.selectMany<MethodRow>(SELECT_METHODS_FOR(placeholders), [...recordIds]).pipe(
        Effect.mapError(dbErrorToRecordError),
        Effect.map((rows) => {
          const grouped = new Map<string, RecordMethod[]>();
          for (const row of rows) {
            const list = grouped.get(row.record_id);
            const method = rowToMethod(row);
            if (list === undefined) grouped.set(row.record_id, [method]);
            else list.push(method);
          }
          return grouped;
        }),
      );
    }

    /** Method id → name for the methods a write is about to reference. */
    function methodNames(
      ids: readonly string[],
    ): Effect.Effect<Map<string, string>, RecordError> {
      return Effect.gen(function* () {
        const wanted = [...new Set(ids)].filter((id) => id !== "");
        if (wanted.length === 0) return new Map<string, string>();
        const placeholders = wanted.map((_, index) => `$${index + 1}`).join(", ");
        const rows = yield* db
          .selectMany<{ method_id: string; method_internal_name: string }>(
            `SELECT method_id, method_internal_name FROM methods WHERE method_id IN (${placeholders})`,
            wanted,
          )
          .pipe(Effect.mapError(dbErrorToRecordError));
        return new Map(rows.map((row) => [row.method_id, row.method_internal_name]));
      });
    }

    function methodsOfRecord(id: string): Effect.Effect<MethodRow[], RecordError> {
      return db
        .selectMany<MethodRow>(SELECT_METHODS_FOR("$1"), [id])
        .pipe(Effect.mapError(dbErrorToRecordError));
    }

    function debt(): Effect.Effect<DebtRecord[], RecordError> {
      return db.selectMany<DebtRow>(SELECT_DEBT).pipe(
        Effect.mapError(dbErrorToRecordError),
        Effect.map((rows) =>
          rows.map((row): DebtRecord => ({
            id: row.record_id,
            paidAt: row.record_credit_at,
            creditAt: row.record_credit_at,
            customerName: row.record_customer_name,
            note: row.record_note,
            fix: row.record_fix,
            total: row.record_total,
          })),
        ),
      );
    }

    function lineNames(
      start: number,
      end: number,
    ): Effect.Effect<RecordLineName[], RecordError> {
      return db
        .selectMany<LineNameRow>(SELECT_LINE_NAMES, [start, end])
        .pipe(
          Effect.mapError(dbErrorToRecordError),
          Effect.map((rows) =>
            rows.map((row): RecordLineName => ({
              recordId: row.record_id,
              kind: row.kind,
              name: row.name,
            })),
          ),
        );
    }

    function byRange(
      start: number,
      end: number,
      query?: string,
    ): Effect.Effect<Record[], RecordError> {
      return Effect.gen(function* () {
        const trimmed = query?.trim() ?? "";
        const bindings: (number | string)[] = [start, end];
        // A `dual` charge's twin lives in this same table, flagged
        // RECORD_FLAG_ADJUSTMENT, so this list shows it as a goods-less
        // `outcoming` row beside the sale it belongs to — and so does the report's
        // classifier rail, which reads the same records with `scopeAll`. The money
        // is where bit 0 is dropped, not the lists; see FLAGS.md.
        let sql = `
          SELECT ${RECORD_COLUMNS} FROM records
          WHERE record_deleted_at IS NULL
            AND ${RECORD_DATE} >= $1 AND ${RECORD_DATE} < $2`;
        if (trimmed !== "") {
          bindings.push(`%${escapeLike(trimmed)}%`);
          sql += `
            AND EXISTS (
              SELECT 1 FROM record_listings rl
              WHERE rl.record_id = records.record_id
                AND rl.record_listing_name LIKE $3 ESCAPE '\\'
            )`;
        }
        sql += ` ORDER BY ${RECORD_DATE} ASC`;

        const rows = yield* db
          .selectMany<RecordRow>(sql, bindings)
          .pipe(Effect.mapError(dbErrorToRecordError));

        const grouped = yield* methodsByRecord(rows.map((row) => row.record_id));
        return rows.map((row) => rowToRecord(row, grouped.get(row.record_id) ?? []));
      });
    }

    function byId(id: string): Effect.Effect<RecordFull, RecordError | NotFound> {
      return Effect.gen(function* () {
        const row = yield* db
          .selectOne<RecordRow>(
            `SELECT ${RECORD_COLUMNS} FROM records
             WHERE record_id = $1 AND record_deleted_at IS NULL`,
            [id],
          )
          .pipe(Effect.catchTag("DbError", (error) => Effect.fail(dbErrorToRecordError(error))));
        const [methodRows, listingRows, discountRows, extraRows] = yield* Effect.all([
          db.selectMany<MethodRow>(SELECT_METHODS_FOR("$1"), [id]),
          db.selectMany<ListingRow>(SELECT_LISTINGS, [id]),
          db.selectMany<DiscountRow>(SELECT_DISCOUNTS, [id]),
          db.selectMany<ExtraRow>(SELECT_EXTRAS, [id]),
        ]).pipe(Effect.mapError(dbErrorToRecordError));
        const discountById = new Map<string, Discount>();
        const discountOrder = new Map<string, string[]>();
        for (const discount of discountRows) {
          const group = discount.record_listing_group_id;
          const order = discountOrder.get(group) ?? [];
          const existing = discountById.get(discount.discount_group_id);
          if (existing === undefined) {
            discountById.set(discount.discount_group_id, {
              id: discount.discount_group_id,
              kind: discount.discount_kind,
              value: discount.discount_value,
              eff: discount.discount_eff,
            });
            order.push(discount.discount_group_id);
          } else {
            // The per-portion copies of one entered discount.
            existing.eff += discount.discount_eff;
          }
          discountOrder.set(group, order);
        }

        const listings = regroupListings(listingRows, discountById, discountOrder);

        const extras: RecordExtra[] = extraRows.map((extra) => ({
          id: extra.record_extra_id,
          name: extra.record_extra_name,
          value: extra.record_extra_value,
          eff: extra.record_extra_eff,
          kind: extra.record_extra_kind,
          flag: extra.record_extra_flag,
        }));

        return {
          ...rowToRecord(row, methodRows.map(rowToMethod)),
          listings,
          extras,
        };
      });
    }

    /**
     * Fails when a payment names a method the catalog does not have.
     *
     * `record_methods.method_id` is no longer a foreign key (SYNC-V2 §7.2: a
     * record pulled from another till may name a method this device does not
     * have), so the local write paths have to check for themselves instead of
     * relying on a constraint violation to surface as a driver error.
     */
    function ensureMethodsKnown(ids: Iterable<string>): Effect.Effect<void, RecordError> {
      return Effect.gen(function* () {
        const wanted = [...new Set(ids)].filter((id) => id !== "");
        if (wanted.length === 0) return;
        const list = wanted.map((_, index) => `$${index + 1}`).join(", ");
        const rows = yield* db
          .selectMany<{ method_id: string }>(
            `SELECT method_id FROM methods
             WHERE method_deleted_at IS NULL AND method_id IN (${list})`,
            wanted,
          )
          .pipe(Effect.mapError(dbErrorToRecordError));
        const known = new Set(rows.map((row) => row.method_id));
        for (const id of wanted) {
          if (!known.has(id)) {
            return yield* Effect.fail(new RecordError({ message: "Metode tidak ditemukan" }));
          }
        }
      });
    }

    /**
     * Fails when a restored event names a product this device does not have.
     *
     * `stocks.product_id` is a foreign key, and the fold only inserts a lot for a
     * product that exists — so an unknown id would restore the journal while its
     * stock silently vanished. Naming the product turns that into a reason the
     * operator can act on. Deleted products count as known: `product.delete` is a
     * tombstone, and an old record still points at the row.
     */
    function ensureProductsKnown(ids: Iterable<string>): Effect.Effect<void, RecordError> {
      return Effect.gen(function* () {
        const wanted = [...new Set(ids)].filter((id) => id !== "");
        if (wanted.length === 0) return;
        const list = wanted.map((_, index) => `$${index + 1}`).join(", ");
        const rows = yield* db
          .selectMany<{ product_id: string }>(
            `SELECT product_id FROM products WHERE product_id IN (${list})`,
            wanted,
          )
          .pipe(Effect.mapError(dbErrorToRecordError));
        const known = new Set(rows.map((row) => row.product_id));
        for (const id of wanted) {
          if (!known.has(id)) {
            return yield* Effect.fail(new RecordError({ message: "Barang tidak ditemukan" }));
          }
        }
      });
    }

    /** The row a write needs before it can decide anything. */
    function readRecord(id: string): Effect.Effect<RecordRow, RecordError> {
      return db
        .selectOne<RecordRow>(
          `SELECT ${RECORD_COLUMNS} FROM records
           WHERE record_id = $1 AND record_deleted_at IS NULL`,
          [id],
        )
        .pipe(
          Effect.catchTag("DbError", (error) => Effect.fail(dbErrorToRecordError(error))),
          Effect.catchTag("NotFound", () =>
            Effect.fail(new RecordError({ message: "Catatan tidak ditemukan" })),
          ),
        );
    }

    /**
     * Every lot this record moved, each carrying what it is worth once the
     * record's own events are gone. Read up front because the write that uses it
     * is one transaction.
     */
    function touchedLots(recordId: string): Effect.Effect<TouchedLot[], RecordError> {
      return Effect.gen(function* () {
        const touched = yield* db
          .selectMany<{
            stock_id: string;
            product_id: string;
            stock_value: number;
            stock_capital: number;
            record_delta: number;
          }>(SELECT_TOUCHED_LOTS, [recordId])
          .pipe(Effect.mapError(dbErrorToRecordError));

        const lots: TouchedLot[] = [];
        for (const lot of touched) {
          const surviving = yield* db
            .selectMany<{
              capital: number;
            }>(SELECT_SURVIVING_CAPITALS, [lot.stock_id, recordId])
            .pipe(Effect.mapError(dbErrorToRecordError));
          const last = surviving[surviving.length - 1];
          // The row minus this record's own movement is exactly what the lot
          // held before it. Replaying the surviving events instead would lose
          // the opening balance a migration wrote straight into `stocks`, which
          // no event ever journalled (see `SELECT_TOUCHED_LOTS`) — a lot that has
          // been sold from since then carries events, so the replay would not
          // even fall back to the row.
          const restored =
            last === undefined || last === null
              ? null
              : { value: lot.stock_value - lot.record_delta, capital: last.capital };
          lots.push({
            stockId: lot.stock_id,
            productId: lot.product_id,
            restored,
            current: { value: lot.stock_value, capital: lot.stock_capital },
            delta: lot.record_delta,
          });
        }
        return lots;
      });
    }

    /** A lot's row after this record's movement has been undone. */
    function restoredLot(lot: TouchedLot): StockLot | null {
      if (lot.restored !== null) {
        return { id: lot.stockId, value: lot.restored.value, capital: lot.restored.capital };
      }
      if (lot.delta > 0) return null;
      // No journal survives and the record only took stock out, which cannot
      // have created the lot: it predates the journal, and its row is the balance.
      return {
        id: lot.stockId,
        value: lot.current.value - lot.delta,
        capital: lot.current.capital,
      };
    }

    /** Statements putting one lot back where its surviving events leave it. */
    function restoreLot(lot: TouchedLot, now: number): Statement[] {
      const touched = touchProduct(lot.productId, now);
      const restored = restoredLot(lot);
      if (restored === null) {
        // Nothing survives and the record put stock *in*: this lot was the
        // record's own doing, so drop it rather than leave an empty husk.
        return [
          { sql: "DELETE FROM stocks WHERE stock_id = $1", bindings: [lot.stockId] },
          touched,
        ];
      }
      return [
        {
          sql: `UPDATE stocks SET
              stock_value = $1, stock_capital = $2, stock_updated_at = $3
            WHERE stock_id = $4`,
          bindings: [restored.value, restored.capital, now, lot.stockId],
        },
        touched,
      ];
    }

    /** FIFO order, which is the order a sale consumes lots in. */
    function readLots(productId: string): Effect.Effect<StockLot[], RecordError> {
      return db.selectMany<LotRow>(SELECT_LOTS, [productId]).pipe(
        Effect.mapError(dbErrorToRecordError),
        Effect.map((rows) =>
          rows.map((row) => ({
            id: row.stock_id,
            value: row.stock_value,
            capital: row.stock_capital,
          })),
        ),
      );
    }

    /**
     * Reverses the stock movement of a record's *pre-journal* lines: the ones
     * whose product has no event naming the record.
     *
     * Before record-linked events existed the movement was baked into `stocks`
     * and nothing in the journal can be replayed for it, so the listing is the
     * only record of what happened. A sale's units go back; a purchase's units
     * come off the lots FIFO, and a shortage is refused rather than written as a
     * negative lot.
     *
     * Shared by `delete` and `set.mode` — a delete puts the goods back, and a flip
     * has to undo the old direction before it books the new one. The events this
     * writes are deliberately unlinked (`record_id` NULL): they compensate a
     * record that is on its way out, so a second reversal must not find them.
     *
     * Returns the lots as they stand once the reversal has landed, so a caller
     * that books a movement of its own in the same transaction plans it against
     * the reversed state.
     */
    function legacyReversal(
      moves: readonly MoveRow[],
      mode: RecordMode,
      journaled: ReadonlySet<string>,
      now: number,
    ): Effect.Effect<{ statements: Statement[]; lots: Map<string, StockLot[]> }, RecordError> {
      return Effect.gen(function* () {
        const statements: Statement[] = [];
        const lots = new Map<string, StockLot[]>();

        for (const move of moves) {
          if (journaled.has(move.product_id)) continue;
          const requestedPcs = move.record_listing_qty * move.listing_unit;
          if (requestedPcs <= 0) continue;
          let planned = lots.get(move.product_id);
          if (planned === undefined) {
            planned = yield* readLots(move.product_id);
            lots.set(move.product_id, planned);
          }

          // A sale took the units out, so a receipt-shaped event puts them back
          // at the cost the line carries per unit of the listing.
          if (mode === "incoming") {
            const capital = move.record_listing_capital / move.listing_unit;
            const received = receivePortion(
              move.product_id,
              { value: requestedPcs, capital },
              now,
            );
            statements.push(...received.statements);
            lots.set(move.product_id, [
              ...planned,
              { id: received.stockId, value: requestedPcs, capital },
            ]);
            continue;
          }

          const consumed = consumeStatements(move.product_id, planned, requestedPcs, now);
          if (consumed.shortage > 0) {
            return yield* Effect.fail(
              new RecordError({
                message: `Stok ${move.record_listing_name} tidak mencukupi untuk membalik catatan`,
              }),
            );
          }
          statements.push(...consumed.statements);
          lots.set(move.product_id, depleteLots(planned, requestedPcs));
        }

        return { statements, lots };
      });
    }

    function bumpRevision(): Effect.Effect<void> {
      return SubscriptionRef.update(revisionRef, (current) => current + 1);
    }

    type RecordCommitExtra = {
      product?: boolean;
      customer?: boolean;
      supplier?: boolean;
      /** When set, the event is written in the same transaction as the statements. */
      activity?: ActivityInput;
    };

    function commit(
      statements: Statement[],
      extra: RecordCommitExtra = {},
    ): Effect.Effect<void, RecordError> {
      // A record commit can touch other groups' tables too: stock movements write
      // `product_events`/`stocks`, and a draft can insert a new `customers` or
      // `suppliers` row for a typed party. Announce only the groups whose tables
      // this commit actually changed; record itself is always included.
      return Effect.gen(function* () {
        if (extra.activity === undefined) {
          yield* db.transaction(statements).pipe(Effect.mapError(dbErrorToRecordError));
        } else {
          yield* activity
            .tx(statements, extra.activity)
            .pipe(Effect.mapError(dbErrorToRecordError));
        }
        yield* notify("record");
        if (extra.product === true) yield* notify("product");
        if (extra.customer === true) yield* notify("customer");
        if (extra.supplier === true) yield* notify("supplier");
      });
    }

    function refreshProducts(): Effect.Effect<void, RecordError> {
      return product
        .refresh()
        .pipe(Effect.mapError((error) => new RecordError({ message: error.message })));
    }

    /**
     * The bounded form for a commit whose moved products are known: re-read only
     * those, so `Bayar` costs O(lines) instead of re-reading the catalogue.
     */
    function refreshProductsFor(ids: Iterable<string>): Effect.Effect<void, RecordError> {
      const list = [...ids];
      if (list.length === 0) return Effect.void;
      return product
        .refreshMany(list)
        .pipe(Effect.mapError((error) => new RecordError({ message: error.message })));
    }

    return {
      get: {
        debt,
        byRange,
        lineNames,
        byId,
        listingHistory(input): Effect.Effect<ListingHistoryPage, RecordError> {
          return Effect.gen(function* () {
            const query = input.query.trim();
            // A blank search means "nothing typed yet", not "every line in the
            // range" — which for a month is ~137k rows.
            if (query === "") return { entries: [], total: 0 };

            const rows = yield* db
              .selectMany<ListingHistoryRow>(SELECT_LISTING_HISTORY, [
                input.start,
                input.end,
                input.mode,
                `%${escapeLike(query)}%`,
                Math.max(1, Math.trunc(input.limit)),
              ])
              .pipe(Effect.mapError(dbErrorToRecordError));

            return {
              entries: rows.map((row): ListingHistoryEntry => ({
                recordId: row.record_id,
                paidAt: row.record_paid_at,
                mode: row.record_mode,
                id: row.record_listing_id,
                name: row.record_listing_name,
                qty: row.record_listing_qty,
                price: row.record_listing_price,
              })),
              total: rows.length === 0 ? 0 : rows[0].total_count,
            };
          });
        },
        revision: revisionRef.changes,
      },
      add: {
        adjustment(input) {
          return Effect.gen(function* () {
            const extras = input.extras
              .map((extra) => ({ ...extra, name: extra.name.trim() }))
              .filter((extra) => extra.name !== "");

            if (extras.length === 0) {
              return yield* Effect.fail(
                new RecordError({ message: "Transaksi harus punya minimal satu baris" }),
              );
            }

            // The lines are the whole transaction: a flat `number` extra each,
            // so its effective value is its value. No goods, no rounding.
            const subTotal = Decimal.sum(...extras.map((extra) => extra.value)).toNumber();
            const total = subTotal;
            if (!(total > 0)) {
              return yield* Effect.fail(
                new RecordError({ message: "Total transaksi tidak boleh nol atau negatif" }),
              );
            }
            yield* ensureMethodsKnown([input.methodId]);

            const now = Date.now();
            const recordId = generateId();
            const statements: Statement[] = [
              insertRecordStatement(
                recordId,
                {
                  createdAt: now,
                  paidAt: now,
                  creditAt: null,
                  rounding: 0,
                  cashier: input.cashier,
                  mode: input.mode,
                  pay: total,
                  note: input.note,
                  fix: 0,
                  customer: { name: "", phone: "" },
                  supplier: { id: null, name: "" },
                  subTotal,
                  total,
                  flag: RECORD_FLAG_ADJUSTMENT,
                },
                now,
              ),
            ];

            for (const extra of extras) {
              statements.push({
                sql: `INSERT INTO record_extras (
                    record_extra_id, record_extra_name, record_id,
                    record_extra_value, record_extra_eff, record_extra_kind
                  ) VALUES ($1, $2, $3, $4, $5, $6)`,
                bindings: [generateId(), extra.name, recordId, extra.value, extra.value, "number"],
              });
            }

            statements.push(insertMethod(recordId, input.methodId, total));

            yield* commit(statements, {
              activity: {
                action: "record.adjustment",
                entity: "record",
                entityId: recordId,
                entityLabel: recordLabel(input.mode, total, 0, true),
                detail: {
                  total,
                  extras: extras.map((extra) => ({ name: extra.name, value: extra.value })),
                },
              },
            });
            yield* bumpRevision();
            // Nothing moved stock, so the product aggregate stays valid.
            return recordId;
          });
        },
        external(input) {
          return Effect.gen(function* () {
            // The import file is the one place the app takes structured data
            // from outside its own writers, so it is held to the same numeric
            // rules as a live cart — an unvalidated line corrupts the stock
            // journal permanently (see ./validate-line.ts). The emptiness rule
            // is the cart's too, so a downloaded extras-only sale restores.
            if (isEmptyTransaction(input.mode, input.listings, input.extras)) {
              return yield* Effect.fail(
                new RecordError({
                  message:
                    input.mode === "incoming"
                      ? "Transaksi harus punya minimal satu barang atau biaya tambahan"
                      : "Transaksi harus punya minimal satu barang",
                }),
              );
            }
            for (const line of input.listings) {
              const message = validateRecordLine(line);
              if (message !== null) {
                return yield* Effect.fail(
                  new RecordError({ message: `Catatan ${input.cashier || "impor"}: ${message}` }),
                );
              }
              // An exported line replays the journal, so its portions are held to
              // the same standard: a wrong sign would append a movement the
              // record's own mode contradicts.
              if (line.portions !== undefined && line.portions.length === 0) {
                return yield* Effect.fail(
                  new RecordError({
                    message: `Catatan ${input.cashier || "impor"}: Baris ${line.name} tidak punya rincian stok`,
                  }),
                );
              }
              for (const portion of line.portions ?? []) {
                const portionMessage = validateRecordPortion(portion, input.mode);
                if (portionMessage !== null) {
                  return yield* Effect.fail(
                    new RecordError({
                      message: `Catatan ${input.cashier || "impor"}: ${line.name} — ${portionMessage}`,
                    }),
                  );
                }
              }
            }
            if (!(input.total > 0)) {
              return yield* Effect.fail(
                new RecordError({
                  message: `Catatan ${input.cashier || "impor"}: Total transaksi tidak boleh nol atau negatif`,
                }),
              );
            }
            yield* ensureMethodsKnown(input.methods.map((method) => method.methodId));

            // The products a restored journal names have to be here: the event
            // names one, and its lot is a projection of the events per product.
            const restoredProducts = new Set<string>();
            for (const line of input.listings) {
              for (const portion of line.portions ?? []) {
                if (portion.event !== null) restoredProducts.add(portion.event.productId);
              }
            }
            yield* ensureProductsKnown(restoredProducts);
            let productTouched = restoredProducts.size > 0;

            const recordId = generateId();
            const now = Date.now();
            const statements: Statement[] = [
              insertRecordStatement(
                recordId,
                {
                  createdAt: input.paidAt,
                  paidAt: input.isCredit ? null : input.paidAt,
                  creditAt: input.isCredit ? input.paidAt : null,
                  rounding: input.rounding,
                  cashier: input.cashier,
                  mode: input.mode,
                  pay: input.pay,
                  note: input.note,
                  fix: input.fix,
                  customer: input.customer,
                  supplier: input.supplier ?? { id: null, name: "" },
                  subTotal: input.subTotal,
                  total: input.total,
                },
                now,
              ),
            ];
            // Lots are read once per product and depleted as lines take from them,
            // since the transaction has not run and a second read would hand out
            // stock an earlier line already took.
            const lotsByProduct = new Map<string, StockLot[]>();

            for (const line of input.listings) {
              // The entered line; its portions share this group id.
              const groupId = generateId();

              // A line exported with its per-lot split is *restored*, not
              // replayed: the journal rows are written as they were and the line
              // points at them, so an import reproduces the original movement
              // instead of inventing a new one out of today's lots. That is what
              // makes a records download a restorable backup.
              if (line.portions !== undefined) {
                const parts = line.portions.map((portion) => {
                  const id = generateId();
                  const event = portion.event;
                  if (event === null) {
                    // The line moved no stock (a manual line, or one written
                    // before the journal reached it): keep its shape, no event.
                    statements.push(
                      insertPortion({
                        id,
                        groupId,
                        recordId,
                        productEventId: null,
                        productId: null,
                        name: line.name,
                        kind: line.kind,
                        unit: portion.unit,
                        price: line.price,
                        qty: portion.qty,
                        capital: portion.capital,
                        total: portion.total,
                      }),
                    );
                    return { id, share: portionShare(line.total, portion.total) };
                  }

                  // The event is appended as-is; the fold at the end of this
                  // record recreates the lot from the journal, so no placeholder
                  // stock row is written here.
                  statements.push(
                    archivedEventStatement({
                      id: event.id,
                      createdAt: event.createdAt,
                      value: event.value,
                      capital: event.capital,
                      note: event.note,
                      productId: event.productId,
                      stockId: event.stockId,
                      recordId,
                    }),
                  );
                  productTouched = true;
                  statements.push(
                    insertPortion({
                      id,
                      groupId,
                      recordId,
                      productEventId: event.id,
                      productId: event.productId,
                      name: line.name,
                      kind: line.kind,
                      unit: portion.unit,
                      price: line.price,
                      qty: portion.qty,
                      capital: portion.capital,
                      total: portion.total,
                    }),
                  );
                  return { id, share: portionShare(line.total, portion.total) };
                });
                // One group id per discount across the portions, the same way
                // the FIFO sale path does it, so the read model regroups them
                // into the single line the cashier entered.
                for (const discount of line.discounts) {
                  const discountGroupId = generateId();
                  for (const part of parts) {
                    statements.push({
                      sql: `INSERT INTO discounts (
                          discount_id, discount_group_id, record_listing_id,
                          discount_kind, discount_value, discount_eff
                        ) VALUES ($1, $2, $3, $4, $5, $6)`,
                      bindings: [
                        generateId(),
                        discountGroupId,
                        part.id,
                        discount.kind,
                        discount.value,
                        discount.eff * part.share,
                      ],
                    });
                  }
                }
                continue;
              }

              const link =
                line.listingId === null
                  ? null
                  : ((yield* db
                      .selectMany<{
                        listing_id: string;
                        product_id: string;
                        listing_unit: number;
                      }>(SELECT_LISTING_LINK, [line.listingId])
                      .pipe(Effect.mapError(dbErrorToRecordError)))[0] ?? null);

              // A line with no catalog link moves no stock: one portion, no event.
              if (link === null || line.qty * (link?.listing_unit ?? 1) === 0) {
                const portionId = generateId();
                statements.push(
                  insertPortion({
                    id: portionId,
                    groupId,
                    recordId,
                    productEventId: null,
                    productId: null,
                    name: line.name,
                    kind: line.kind,
                    unit: 1,
                    price: line.price,
                    qty: line.qty,
                    capital: line.capital,
                    total: line.total,
                  }),
                );
                statements.push(...insertDiscounts(portionId, line.discounts, 1));
                continue;
              }

              if (input.mode === "outcoming") {
                // A purchase arrives as its own cost lot; one portion points at it.
                // Listing capital is per listing unit; a lot's capital is per pc.
                const received = receivePortion(
                  link.product_id,
                  {
                    value: line.qty * link.listing_unit,
                    capital: line.capital / link.listing_unit,
                  },
                  now,
                  recordId,
                );
                statements.push(...received.statements);
                productTouched = true;
                const portionId = generateId();
                statements.push(
                  insertPortion({
                    id: portionId,
                    groupId,
                    recordId,
                    productEventId: received.eventId,
                    productId: link.product_id,
                    name: line.name,
                    kind: line.kind,
                    unit: link.listing_unit,
                    price: line.price,
                    qty: line.qty,
                    capital: line.capital,
                    total: line.total,
                  }),
                );
                statements.push(...insertDiscounts(portionId, line.discounts, 1));
                continue;
              }

              // A sale consumes FIFO: one portion per lot it takes from.
              const pcs = line.qty * link.listing_unit;
              let lots = lotsByProduct.get(link.product_id);
              if (lots === undefined) {
                lots = yield* readLots(link.product_id);
              }
              const {
                statements: consumed,
                shortage,
                portions,
              } = consumeStatements(link.product_id, lots, pcs, now, "", recordId);
              if (shortage > 0) {
                return yield* Effect.fail(
                  new RecordError({ message: `Stok ${line.name} tidak mencukupi` }),
                );
              }
              statements.push(...consumed);
              productTouched = true;
              const parts = portions.map((portion) => {
                const share = portion.pcs / pcs;
                const qty = portion.pcs / link.listing_unit;
                const id = generateId();
                statements.push(
                  insertPortion({
                    id,
                    groupId,
                    recordId,
                    productEventId: portion.eventId,
                    productId: link.product_id,
                    name: line.name,
                    kind: line.kind,
                    unit: link.listing_unit,
                    price: line.price,
                    qty,
                    capital: portion.capital * link.listing_unit,
                    total: line.total * share,
                  }),
                );
                return { id, share };
              });
              for (const discount of line.discounts) {
                const discountGroupId = generateId();
                for (const part of parts) {
                  statements.push({
                    sql: `INSERT INTO discounts (
                        discount_id, discount_group_id, record_listing_id,
                        discount_kind, discount_value, discount_eff
                      ) VALUES ($1, $2, $3, $4, $5, $6)`,
                    bindings: [
                      generateId(),
                      discountGroupId,
                      part.id,
                      discount.kind,
                      discount.value,
                      discount.eff * part.share,
                    ],
                  });
                }
              }
              lotsByProduct.set(link.product_id, depleteLots(lots, pcs));
            }

            // A restored journal is a projection, not a cache: re-fold every
            // affected product's lots from the events just written (and the ones
            // the target already had), exactly as a sync pull does. Without this
            // the import would write history and leave the stock screen showing
            // the old balance.
            if (restoredProducts.size > 0) {
              statements.push(...rebuildStockStatements([...restoredProducts]));
            }

            for (const extra of input.extras) {
              statements.push({
                sql: `INSERT INTO record_extras (
                    record_extra_id, record_extra_name, record_id,
                    record_extra_value, record_extra_eff, record_extra_kind
                  ) VALUES ($1, $2, $3, $4, $5, $6)`,
                bindings: [generateId(), extra.name, recordId, extra.value, extra.eff, extra.kind],
              });
            }
            for (const method of input.methods) {
              statements.push(insertMethod(recordId, method.methodId, method.pay));
            }

            yield* commit(statements, { product: productTouched });
            yield* bumpRevision();
            // Stock moved, so the product aggregate is stale; this runs after the
            // commit, as it does for every other record write.
            yield* refreshProducts();
          });
        },
        draft(input) {
          return Effect.gen(function* () {
            const lines = input.listings.filter((line) => line.qty > 0);
            // A sale may carry charges and no goods: the goods grid can be left
            // empty while a delivery fee or a service charge is rung up, and the
            // record then moves no stock at all. A purchase is the goods, so it
            // still needs a line — as does a sale with no extras.
            if (isEmptyTransaction(input.mode, lines, input.extras)) {
              return yield* Effect.fail(
                new RecordError({
                  message:
                    input.mode === "incoming"
                      ? "Transaksi harus punya minimal satu barang atau biaya tambahan"
                      : "Transaksi harus punya minimal satu barang",
                }),
              );
            }
            for (const line of lines) {
              // One implementation, shared with the JSON import boundary.
              const message = validateRecordLine(line);
              if (message !== null) {
                return yield* Effect.fail(new RecordError({ message }));
              }
            }
            // No path may store a record whose total is zero or negative: the
            // sale screen refuses it, and so must a direct caller.
            if (!(input.total > 0)) {
              return yield* Effect.fail(
                new RecordError({ message: "Total transaksi tidak boleh nol atau negatif" }),
              );
            }
            yield* ensureMethodsKnown(input.methods.map((method) => method.methodId));

            const isPurchase = input.mode === "outcoming";
            const allocations = isPurchase
              ? allocateCapital(
                  lines.map((line) => ({
                    qty: line.qty,
                    unit: line.unit,
                    price: line.price,
                    discounts: line.discounts,
                  })),
                  roundMoney(new Decimal(input.total).plus(input.rounding), input.fix),
                  input.fix,
                )
              : null;
            if (isPurchase && allocations === null) {
              return yield* Effect.fail(
                new RecordError({ message: "Total barang tidak boleh nol" }),
              );
            }
            if (allocations !== null) {
              for (let index = 0; index < allocations.length; index++) {
                if (allocations[index].capital.isNegative()) {
                  return yield* Effect.fail(
                    new RecordError({
                      message: `Modal ${lines[index].name || "barang"} tidak valid`,
                    }),
                  );
                }
              }
            }

            // A new listing's code collides with nothing: every code is unique
            // across live listings (case-insensitively), so two codes in one
            // cart, or one that already belongs to a catalogue listing, is
            // refused before the write. The rule is the app's — the table has no
            // unique index since `migration-56` — so this check is what keeps it.
            const manualCodes = new Map<string, string>();
            for (const line of lines) {
              if (line.listingId !== null) continue;
              const code = line.code.trim().toLowerCase();
              if (code === "") continue;
              const previous = manualCodes.get(code);
              if (previous !== undefined) {
                return yield* Effect.fail(
                  new RecordError({
                    message: `Kode ${code} dipakai lebih dari satu barang (${previous} dan ${line.name})`,
                  }),
                );
              }
              manualCodes.set(code, line.name);
            }
            if (manualCodes.size > 0) {
              const codes = [...manualCodes.keys()];
              const placeholders = codes.map((_, index) => `$${index + 1}`).join(", ");
              const taken = yield* db
                .selectMany<{ listing_code: string; listing_name: string }>(
                  `SELECT listing_code, listing_name FROM listings
                   WHERE listing_deleted_at IS NULL
                     AND lower(listing_code) IN (${placeholders})`,
                  codes,
                )
                .pipe(Effect.mapError(dbErrorToRecordError));
              if (taken.length > 0) {
                const first = taken[0];
                return yield* Effect.fail(
                  new RecordError({
                    message: `Kode ${first.listing_code} sudah dipakai oleh ${first.listing_name}`,
                  }),
                );
              }
            }

            const recordId = generateId();
            const now = Date.now();
            const statements: Statement[] = [];

            // The customer is a name/phone snapshot on the record. A new typed
            // customer is matched by name first, then created in the transaction.
            const wantedName = input.customer.name.trim();
            const wantedPhone = input.customer.phone.trim();
            let customerName = "";
            let customerPhone = "";
            let customerInserted = false;
            if (input.customer.id !== null && input.customer.id !== "") {
              const rows = yield* db
                .selectMany<CustomerRow>(
                  `SELECT customer_name, customer_phone FROM customers
                   WHERE customer_id = $1 AND customer_deleted_at IS NULL`,
                  [input.customer.id],
                )
                .pipe(Effect.mapError(dbErrorToRecordError));
              const found = rows[0];
              // A set id wins; if the row vanished, the record carries no
              // customer rather than resurrecting half-typed text.
              customerName = found?.customer_name ?? "";
              customerPhone = found?.customer_phone ?? "";
            } else if (wantedName !== "") {
              const rows = yield* db
                .selectMany<CustomerRow>(
                  `SELECT customer_name, customer_phone FROM customers
                   WHERE customer_deleted_at IS NULL AND lower(customer_name) = lower($1)
                   ORDER BY customer_updated_at DESC LIMIT 1`,
                  [wantedName],
                )
                .pipe(Effect.mapError(dbErrorToRecordError));
              const found = rows[0];
              if (found !== undefined) {
                customerName = found.customer_name;
                customerPhone = found.customer_phone;
              } else {
                customerName = wantedName;
                customerPhone = wantedPhone;
                statements.push({
                  sql: `INSERT INTO customers (
                      customer_id, customer_name, customer_phone,
                      customer_updated_at, customer_sync_at
                    ) VALUES ($1, $2, $3, $4, NULL)`,
                  bindings: [generateId(), customerName, customerPhone, now],
                });
                customerInserted = true;
              }
            }

            // The supplier is the purchase counterparty, with the same
            // id-or-name behavior as the customer snapshot.
            const wantedSupplier = input.supplier.name.trim();
            let supplierId: string | null = null;
            let supplierName = "";
            let supplierInserted = false;
            if (input.supplier.id !== null && input.supplier.id !== "") {
              const rows = yield* db
                .selectMany<SupplierRow>(
                  `SELECT supplier_id, supplier_name FROM suppliers
                   WHERE supplier_id = $1 AND supplier_deleted_at IS NULL`,
                  [input.supplier.id],
                )
                .pipe(Effect.mapError(dbErrorToRecordError));
              supplierId = rows[0]?.supplier_id ?? null;
              supplierName = rows[0]?.supplier_name ?? "";
            } else if (wantedSupplier !== "") {
              const rows = yield* db
                .selectMany<SupplierRow>(
                  `SELECT supplier_id, supplier_name FROM suppliers
                   WHERE supplier_deleted_at IS NULL AND lower(supplier_name) = lower($1)
                   ORDER BY supplier_updated_at DESC LIMIT 1`,
                  [wantedSupplier],
                )
                .pipe(Effect.mapError(dbErrorToRecordError));
              const found = rows[0];
              if (found !== undefined) {
                supplierId = found.supplier_id;
                supplierName = found.supplier_name;
              } else {
                supplierId = generateId();
                supplierName = wantedSupplier;
                statements.push({
                  sql: `INSERT INTO suppliers (
                      supplier_id, supplier_name, supplier_note,
                      supplier_updated_at, supplier_sync_at, supplier_deleted_at
                    ) VALUES ($1, $2, '', $3, NULL, NULL)`,
                  bindings: [supplierId, supplierName, now],
                });
                supplierInserted = true;
              }
            }

            statements.push(
              insertRecordStatement(
                recordId,
                {
                  createdAt: now,
                  paidAt: input.paidAt,
                  creditAt: input.creditAt,
                  rounding: input.rounding,
                  cashier: input.cashier,
                  mode: input.mode,
                  pay: input.pay,
                  note: input.note,
                  fix: input.fix,
                  customer: { name: customerName, phone: customerPhone },
                  supplier: { id: supplierId, name: supplierName },
                  subTotal: input.subTotal,
                  total: input.total,
                },
                now,
              ),
            );

            const lotsByProduct = new Map<string, StockLot[]>();
            let productTouched = false;
            for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
              const line = lines[lineIndex];
              const groupId = generateId();
              const pcs = line.qty * line.unit;
              const lineTotal = new Decimal(line.price)
                .times(line.qty)
                .minus(
                  line.discounts.reduce(
                    (total, discount) => total.plus(discount.eff),
                    new Decimal(0),
                  ),
                );
              // Choice (a) from the design: the record keeps qty in pcs and the
              // price per pc, so `price × qty` is still the line total.
              const pricePerPcs = new Decimal(line.price).div(line.unit).toNumber();

              let productId: string | null = null;
              if (line.listingId !== null) {
                const rows = yield* db
                  .selectMany<CatalogueLinkRow>(SELECT_CATALOGUE_LINK, [line.listingId])
                  .pipe(Effect.mapError(dbErrorToRecordError));
                const link = rows[0];
                productId = link?.product_id ?? null;
                // The line is the operator's latest word on the goods; a renamed
                // (or, on a sale, repriced) listing is the only thing that reaches
                // the catalogue — the record keeps its own snapshot either way.
                if (link !== undefined) {
                  const written: CatalogueLink = {
                    listingId: link.listing_id,
                    productId: link.product_id,
                    listingName: link.listing_name,
                    listingPrice: link.listing_price,
                    listingUnit: link.listing_unit,
                    siblings: link.siblings,
                  };
                  statements.push(...catalogueStatements(written, line, input.mode, now));
                }
              } else {
                // A hand-entered line becomes a real product and listing.
                productId = generateId();
                const listingId = generateId();
                const code = line.code.trim().toLowerCase();
                statements.push(insertProductRow(productId, line.name.trim(), now));
                statements.push(
                  insertListingRow(
                    listingId,
                    productId,
                    {
                      name: line.name.trim(),
                      price: line.price,
                      unit: line.unit,
                      kind: line.kind,
                      code: code === "" ? null : code,
                    },
                    now,
                  ),
                );
              }

              // A catalog line whose listing disappeared still belongs on the
              // record; it just moves no stock.
              if (productId !== null) productTouched = true;
              if (productId === null) {
                const portionId = generateId();
                statements.push(
                  insertPortion({
                    id: portionId,
                    groupId,
                    recordId,
                    productEventId: null,
                    productId: null,
                    name: line.name,
                    kind: line.kind,
                    unit: line.unit,
                    price: pricePerPcs,
                    qty: pcs,
                    capital: 0,
                    total: lineTotal.toNumber(),
                  }),
                );
                statements.push(
                  ...insertDiscounts(
                    portionId,
                    line.discounts.filter((discount) => discount.eff !== 0),
                    1,
                  ),
                );
                continue;
              }

              let lots = lotsByProduct.get(productId);
              if (lots === undefined) lots = yield* readLots(productId);

              if (isPurchase) {
                const allocation = allocations![lineIndex];
                const received = receiveAtCapital(
                  productId,
                  lots,
                  { pcs, capital: allocation.capital.toNumber() },
                  now,
                  input.fix,
                  recordId,
                );
                statements.push(...received.statements);
                lotsByProduct.set(productId, received.lots);
                const portionId = generateId();
                statements.push(
                  insertPortion({
                    id: portionId,
                    groupId,
                    recordId,
                    productEventId: received.eventId,
                    productId,
                    name: line.name,
                    kind: line.kind,
                    unit: line.unit,
                    price: pricePerPcs,
                    qty: pcs,
                    capital: received.capital,
                    total: lineTotal.toNumber(),
                  }),
                );
                statements.push(
                  ...insertDiscounts(
                    portionId,
                    line.discounts.filter((discount) => discount.eff !== 0),
                    1,
                  ),
                );
                continue;
              }

              let portions: { eventId: string; stockId: string; take: number; capital: number }[];
              if (lots.length === 0) {
                // No lot at all: open one that already carries the oversold
                // quantity, with no capital to copy.
                const received = receivePortion(
                  productId,
                  { value: -pcs, capital: 0 },
                  now,
                  recordId,
                );
                statements.push(...received.statements);
                portions = [
                  { eventId: received.eventId, stockId: received.stockId, take: pcs, capital: 0 },
                ];
                lotsByProduct.set(productId, [{ id: received.stockId, value: -pcs, capital: 0 }]);
              } else {
                const drained = drainStatements(productId, lots, pcs, now, "", recordId);
                statements.push(...drained.statements);
                portions = drained.portions;
                lotsByProduct.set(productId, drained.lots);
              }

              const parts = portions.map((portion) => {
                const share = new Decimal(portion.take).div(pcs);
                const id = generateId();
                statements.push(
                  insertPortion({
                    id,
                    groupId,
                    recordId,
                    productEventId: portion.eventId,
                    productId,
                    name: line.name,
                    kind: line.kind,
                    unit: line.unit,
                    price: pricePerPcs,
                    qty: portion.take,
                    capital: portion.capital,
                    total: lineTotal.times(share).toNumber(),
                  }),
                );
                return { id, share: share.toNumber() };
              });

              for (const discount of line.discounts) {
                if (discount.eff === 0) continue;
                const discountGroupId = generateId();
                for (const part of parts) {
                  statements.push({
                    sql: `INSERT INTO discounts (
                        discount_id, discount_group_id, record_listing_id,
                        discount_kind, discount_value, discount_eff
                      ) VALUES ($1, $2, $3, $4, $5, $6)`,
                    bindings: [
                      generateId(),
                      discountGroupId,
                      part.id,
                      discount.kind,
                      discount.value,
                      new Decimal(discount.eff).times(part.share).toNumber(),
                    ],
                  });
                }
              }
            }

            for (const extra of input.extras) {
              if (extra.eff === 0) continue;
              statements.push({
                sql: `INSERT INTO record_extras (
                    record_extra_id, record_extra_name, record_id,
                    record_extra_value, record_extra_eff, record_extra_kind,
                    record_extra_flag
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                bindings: [
                  generateId(),
                  extra.name,
                  recordId,
                  extra.value,
                  extra.eff,
                  extra.kind,
                  extra.flag,
                ],
              });
            }
            for (const method of input.methods) {
              // A credit keeps its chosen methods at zero so settlement can
              // reuse them; a cash record drops unused zero rows.
              if (method.pay === 0 && input.creditAt === null) continue;
              statements.push(insertMethod(recordId, method.methodId, method.pay));
            }
            for (const picture of input.images) {
              statements.push({
                sql: `INSERT INTO record_images (
                    record_image_id, record_image_order, record_image_name,
                    record_image_mime, record_id
                  ) VALUES ($1, $2, $3, $4, $5)`,
                bindings: [generateId(), picture.order, picture.name, picture.mime, recordId],
              });
            }

            const methodNamesById = yield* methodNames(
              input.methods.map((method) => method.methodId),
            );
            const methodLabel = input.methods
              .map((method) => methodNamesById.get(method.methodId) ?? method.methodId)
              .filter((name, index, all) => all.indexOf(name) === index)
              .join(", ");
            const items = lines.map((line) => ({
              name: line.name,
              qty: line.qty,
              price: line.price,
            }));
            const draftActivity: ActivityInput =
              input.mode === "incoming"
                ? {
                    action: "record.sale",
                    entity: "record",
                    entityId: recordId,
                    entityLabel: recordLabel("incoming", input.total, input.fix),
                    detail: {
                      total: input.total,
                      rounding: input.rounding,
                      method: methodLabel,
                      lines: lines.length,
                      items,
                    },
                  }
                : {
                    action: "record.purchase",
                    entity: "record",
                    entityId: recordId,
                    entityLabel: recordLabel("outcoming", input.total, input.fix),
                    detail: {
                      total: input.total,
                      lines: lines.length,
                      items,
                    },
                  };

            // A `dual` charge books twice: the sale carries it, and the twin
            // books the same money from the paying-out side. Its statements go
            // into this same list, so neither half can be stored without the
            // other — the commit is the unit of work, not the record.
            const mirror = mirrorStatements(input.mirror, recordId, now);
            if (mirror !== null) statements.push(...mirror);

            // The cart has become a record; remove it in the same transaction.
            statements.push({
              sql: "DELETE FROM tx_records WHERE tx_record_id = $1",
              bindings: [input.draftId],
            });

            yield* commit(statements, {
              product: productTouched,
              customer: customerInserted,
              supplier: supplierInserted,
              activity: draftActivity,
            });
            yield* bumpRevision();
            // Stock moved, so the product aggregate is stale. A failure here must
            // not fail the submit: the record is already committed. Only the
            // products this record touched are re-read — the cart cannot have
            // moved anything else, and a full catalogue read here would put an
            // O(catalogue) scan between `Bayar` and its success dialog.
            yield* refreshProductsFor(lotsByProduct.keys()).pipe(
              // Effect.logError only writes to the webview console — the app
              // log file (Setting → Log) never sees it, and a stale catalogue
              // after a committed sale is otherwise unexplainable.
              Effect.catchAll((error) =>
                Effect.sync(() =>
                  log.error(`record: gagal refresh produk setelah submit: ${error.message}`),
                ),
              ),
            );
            return recordId;
          });
        },
      },
      count: {
        summary: (start, end) =>
          db.selectMany<SummaryRow>(SELECT_SUMMARY, [start, end]).pipe(
            Effect.mapError(dbErrorToRecordError),
            Effect.map((rows): RecordSummary[] =>
              rows.map((row) => ({ mode: row.mode, count: row.count, total: row.total })),
            ),
          ),
      },
      set: {
        paidAt(id, paidAt) {
          return Effect.gen(function* () {
            const record = yield* readRecord(id);
            const now = Date.now();
            const activityInput: ActivityInput | undefined =
              record.record_paid_at === paidAt
                ? undefined
                : {
                    action: "record.date_update",
                    entity: "record",
                    entityId: id,
                    entityLabel: recordLabel(
                      record.record_mode,
                      recordGrandTotal(record),
                      record.record_fix,
                    ),
                    detail: { changes: { paidAt: { from: record.record_paid_at, to: paidAt } } },
                  };
            yield* commit(
              [
                {
                  sql: `UPDATE records SET
                    record_paid_at = $1, record_updated_at = max($2, record_updated_at + 1), record_sync_at = NULL
                  WHERE record_id = $3`,
                  bindings: [paidAt, now, id],
                },
              ],
              { activity: activityInput },
            );
            yield* bumpRevision();
          });
        },
        creditAt(id, creditAt) {
          return Effect.gen(function* () {
            const record = yield* readRecord(id);
            const now = Date.now();
            const activityInput: ActivityInput | undefined =
              record.record_credit_at === creditAt
                ? undefined
                : {
                    action: "record.date_update",
                    entity: "record",
                    entityId: id,
                    entityLabel: recordLabel(
                      record.record_mode,
                      recordGrandTotal(record),
                      record.record_fix,
                    ),
                    detail: {
                      changes: { creditAt: { from: record.record_credit_at, to: creditAt } },
                    },
                  };
            yield* commit(
              [
                {
                  sql: `UPDATE records SET
                    record_credit_at = $1, record_updated_at = max($2, record_updated_at + 1), record_sync_at = NULL
                  WHERE record_id = $3`,
                  bindings: [creditAt, now, id],
                },
              ],
              { activity: activityInput },
            );
            yield* bumpRevision();
          });
        },
        note(id, note) {
          return Effect.gen(function* () {
            const record = yield* readRecord(id);
            const now = Date.now();
            const activityInput: ActivityInput | undefined =
              record.record_note === note
                ? undefined
                : {
                    action: "record.note_update",
                    entity: "record",
                    entityId: id,
                    entityLabel: recordLabel(
                      record.record_mode,
                      recordGrandTotal(record),
                      record.record_fix,
                    ),
                    detail: { changes: { note: { from: record.record_note, to: note } } },
                  };
            yield* commit(
              [
                {
                  sql: `UPDATE records SET
                    record_note = $1, record_updated_at = max($2, record_updated_at + 1), record_sync_at = NULL
                  WHERE record_id = $3`,
                  bindings: [note, now, id],
                },
              ],
              { activity: activityInput },
            );
            yield* bumpRevision();
          });
        },
        lineCapital(id, listingId, input) {
          return Effect.gen(function* () {
            const reason = input.reason.trim();
            if (!Number.isFinite(input.capital) || input.capital < 0) {
              return yield* Effect.fail(new RecordError({ message: "Modal tidak valid" }));
            }
            // The note is the only trace of this write, so a blank reason would
            // leave a cost that changed with nobody's name on it.
            if (reason === "") {
              return yield* Effect.fail(new RecordError({ message: "Alasan wajib diisi" }));
            }
            const record = yield* readRecord(id);
            // `listingId` is the line's group id: one sale of one product can be
            // several rows, one per lot it drew from. The entered figure is a
            // cost per listing unit, which is what every portion stores, so all
            // of them take it and the line's cost becomes exactly what was typed.
            const portions = yield* db
              .selectMany<{ capital: number; qty: number; name: string }>(
                `SELECT record_listing_capital AS capital, record_listing_qty AS qty,
                        record_listing_name AS name
                 FROM record_listings
                 WHERE record_listing_group_id = $1 AND record_id = $2`,
                [listingId, id],
              )
              .pipe(Effect.mapError(dbErrorToRecordError));
            const first = portions[0];
            if (first === undefined) {
              return yield* Effect.fail(
                new RecordError({ message: "Baris itu bukan bagian dari catatan ini" }),
              );
            }
            // A restatement of the same figure would still bump the revision and
            // re-read the page for nothing, and would add a note line saying
            // nothing changed.
            if (portions.every((portion) => portion.capital === input.capital)) return;

            // The line's cost as the page reads it: qty-weighted, because a
            // portion is as many listing units as it took from its lot.
            const qty = portions.reduce((sum, portion) => sum + portion.qty, 0);
            const from =
              qty > 0
                ? portions.reduce((sum, portion) => sum + portion.capital * portion.qty, 0) / qty
                : first.capital;

            const money = (value: number) => value.toLocaleString("id-ID");
            const entry = `Perbaikan modal ${first.name}: ${money(from)} → ${money(
              input.capital,
            )} — ${reason} (${input.by.trim() || "admin"})`;
            const note =
              record.record_note.trim() === ""
                ? entry
                : `${record.record_note.trimEnd()}\n${entry}`;
            const now = Date.now();
            yield* commit(
              [
                {
                  sql: `UPDATE record_listings SET record_listing_capital = $1
                        WHERE record_listing_group_id = $2 AND record_id = $3`,
                  bindings: [input.capital, listingId, id],
                },
                {
                  sql: `UPDATE records SET
                      record_note = $1, record_updated_at = max($2, record_updated_at + 1), record_sync_at = NULL
                    WHERE record_id = $3`,
                  bindings: [note, now, id],
                },
              ],
              {
                activity: {
                  action: "record.cost_update",
                  entity: "record",
                  entityId: id,
                  entityLabel: recordLabel(
                    record.record_mode,
                    recordGrandTotal(record),
                    record.record_fix,
                  ),
                  detail: {
                    listing: first.name,
                    lineId: listingId,
                    from,
                    to: input.capital,
                    reason,
                  },
                },
              },
            );
            yield* bumpRevision();
          });
        },
        payment(id, payments) {
          return Effect.gen(function* () {
            const record = yield* readRecord(id);
            // An outstanding credit has nothing tendered to correct — the money is
            // written by `payCredit` when it is settled, and restating it here
            // would clear the debt without moving any cash.
            if (record.record_credit_at !== null && record.record_paid_at === null) {
              return yield* Effect.fail(
                new RecordError({ message: "Kredit yang belum dibayar tidak punya pembayaran" }),
              );
            }
            if (payments.length === 0) {
              return yield* Effect.fail(new RecordError({ message: "Minimal satu pembayaran" }));
            }
            if (payments.some((payment) => !Number.isFinite(payment.pay) || payment.pay < 0)) {
              return yield* Effect.fail(
                new RecordError({ message: "Jumlah pembayaran tidak valid" }),
              );
            }
            // Underpaying is not a correction, it is a different fact — a credit —
            // and `toCredit` is the write that records it. Told here rather than
            // only in the dialog so an import or a retry cannot leave a record
            // short of its own total.
            const owed = roundToFix(
              record.record_total + record.record_rounding,
              record.record_fix,
            );
            const paid = payments.reduce((sum, payment) => sum + payment.pay, 0);
            if (paid < owed) {
              return yield* Effect.fail(
                new RecordError({
                  message: `Pembayaran tidak cukup, minimal ${owed.toLocaleString("id-ID")}`,
                }),
              );
            }
            // The catalogue is a handful of rows; reading it whole avoids building
            // a placeholder list for however many payments the cashier added.
            const known = yield* db
              .selectMany<{ method_id: string }>("SELECT method_id FROM methods", [])
              .pipe(Effect.mapError(dbErrorToRecordError));
            const ids = new Set(known.map((row) => row.method_id));
            if (payments.some((payment) => !ids.has(payment.methodId))) {
              return yield* Effect.fail(new RecordError({ message: "Metode tidak ditemukan" }));
            }

            const oldMethods = yield* methodsOfRecord(id);
            const newNames = yield* methodNames(payments.map((payment) => payment.methodId));
            const fromPayments = oldMethods.map((method) => ({
              method: method.method_internal_name ?? method.method_id,
              pay: method.record_method_pay,
            }));
            const toPayments = payments.map((payment) => ({
              method: newNames.get(payment.methodId) ?? payment.methodId,
              pay: payment.pay,
            }));
            const paymentChanged =
              fromPayments.length !== toPayments.length ||
              fromPayments.some(
                (payment, index) =>
                  payment.method !== toPayments[index]?.method ||
                  payment.pay !== toPayments[index]?.pay,
              );
            const now = Date.now();
            yield* commit(
              [
                // The split is replaced, not patched: a removed method has no row to
                // update, and a re-ordered one keeps its position in the new list.
                { sql: "DELETE FROM record_methods WHERE record_id = $1", bindings: [id] },
                ...payments.map((payment) => insertMethod(id, payment.methodId, payment.pay)),
                {
                  sql: `UPDATE records SET
                      record_pay = $1, record_updated_at = max($2, record_updated_at + 1), record_sync_at = NULL
                    WHERE record_id = $3`,
                  bindings: [paid, now, id],
                },
              ],
              {
                activity: paymentChanged
                  ? {
                      action: "record.payment_update",
                      entity: "record",
                      entityId: id,
                      entityLabel: recordLabel(
                        record.record_mode,
                        recordGrandTotal(record),
                        record.record_fix,
                      ),
                      detail: {
                        changes: { payment: { from: fromPayments, to: toPayments } },
                      },
                    }
                  : undefined,
              },
            );
            yield* bumpRevision();
          });
        },
        toCredit(id) {
          // A credit carries no tendered money, but keep its method rows at zero:
          // that preserves the split the user chose if the credit is settled later.
          return Effect.gen(function* () {
            const record = yield* readRecord(id);
            const now = Date.now();
            const current = yield* methodsOfRecord(id);
            const total = roundToFix(record.record_total, record.record_fix);
            yield* commit(
              [
                { sql: "DELETE FROM record_methods WHERE record_id = $1", bindings: [id] },
                ...current.map((method) => insertMethod(id, method.method_id, 0)),
                {
                  sql: `UPDATE records SET
                      record_credit_at = $1, record_paid_at = NULL,
                      record_pay = 0, record_rounding = 0,
                      record_updated_at = max($1, record_updated_at + 1), record_sync_at = NULL
                    WHERE record_id = $2`,
                  bindings: [now, id],
                },
              ],
              {
                activity: {
                  action: "record.credit_open",
                  entity: "record",
                  entityId: id,
                  entityLabel: recordLabel(
                    record.record_mode,
                    recordGrandTotal(record),
                    record.record_fix,
                  ),
                  detail: { total },
                },
              },
            );
            yield* bumpRevision();
          });
        },
        payCredit(id, input) {
          return Effect.gen(function* () {
            if (!Number.isFinite(input.pay) || input.pay < 0 || !Number.isFinite(input.rounding)) {
              return yield* Effect.fail(
                new RecordError({ message: "Pembayaran atau pembulatan tidak valid" }),
              );
            }
            // Settling is what removes the record from the debt list, so the
            // state check has to live here and not only in the dialog: a call on
            // a cash sale used to rewrite its payment, a second call on an
            // already-settled credit re-stamped `paid_at`, and an underpayment
            // cleared the debt while leaving the shop short.
            const record = yield* readRecord(id);
            if (record.record_credit_at === null) {
              return yield* Effect.fail(
                new RecordError({ message: "Catatan ini bukan transaksi kredit" }),
              );
            }
            if (record.record_paid_at !== null) {
              return yield* Effect.fail(new RecordError({ message: "Kredit ini sudah dibayar" }));
            }
            const owed = roundToFix(
              record.record_total + record.record_rounding + input.rounding,
              record.record_fix,
            );
            if (input.pay < owed) {
              return yield* Effect.fail(
                new RecordError({
                  message: `Pembayaran tidak cukup, minimal ${owed.toLocaleString("id-ID")}`,
                }),
              );
            }
            const methods = yield* methodsOfRecord(id);
            const now = Date.now();
            // Keep every method row: a credit can be split, and settlement must
            // not collapse the many-to-one relation. Without a per-method split
            // in the debt dialog, the first method carries the whole payment and
            // the others stay at zero.
            const statements: Statement[] = methods.map((method, index) => ({
              sql: "UPDATE record_methods SET record_method_pay = $1 WHERE record_method_id = $2",
              bindings: [index === 0 ? input.pay : 0, method.record_method_id],
            }));
            statements.push({
              // The unsettled-credit condition is repeated in the write so a
              // concurrent settlement fails instead of overwriting the first.
              sql: `UPDATE records SET
                  record_pay = $1, record_rounding = $2,
                  record_paid_at = $3, record_updated_at = max($3, record_updated_at + 1), record_sync_at = NULL
                WHERE record_id = $4
                  AND record_credit_at IS NOT NULL AND record_paid_at IS NULL`,
              bindings: [input.pay, input.rounding, now, id],
            });
            const method = methods[0]?.method_internal_name;
            yield* commit(statements, {
              activity: {
                action: "record.credit_settle",
                entity: "record",
                entityId: id,
                entityLabel: recordLabel(
                  record.record_mode,
                  recordGrandTotal(record),
                  record.record_fix,
                ),
                detail: {
                  pay: input.pay,
                  rounding: input.rounding,
                  ...(method ? { method } : {}),
                },
              },
            });
            yield* bumpRevision();
          });
        },
        mode(id, mode) {
          return Effect.gen(function* () {
            const record = yield* readRecord(id);
            if (record.record_mode === mode) return id;

            const now = Date.now();
            const newId = generateId();
            const becomesPurchase = mode === "outcoming";

            // The whole old aggregate is read up front: the replacement is a copy
            // of it in the other mode, and the tombstone and the copy have to be
            // one transaction — a flip that landed half way would leave the shop
            // either short a record or holding it twice.
            const [listings, methods, extras, images, discountRows, events] = yield* Effect.all([
              db.selectMany<ListingRow>(SELECT_LISTINGS, [id]),
              db.selectMany<{
                record_method_id: string;
                method_id: string;
                record_method_pay: number;
              }>(SELECT_METHOD_ROWS, [id]),
              db.selectMany<ExtraRow>(SELECT_EXTRAS, [id]),
              db.selectMany<{
                record_image_order: number;
                record_image_name: string;
                record_image_mime: string;
              }>(SELECT_IMAGE_ROWS, [id]),
              db.selectMany<{
                discount_group_id: string;
                record_listing_id: string;
                discount_kind: DiscountKind;
                discount_value: number;
                discount_eff: number;
              }>(SELECT_DISCOUNT_ROWS, [id]),
              db.selectMany<{
                product_id: string;
                stock_id: string | null;
                product_event_value: number;
                product_event_capital: number;
              }>(SELECT_LINKED_EVENTS, [id]),
            ]).pipe(Effect.mapError(dbErrorToRecordError));

            const statements: Statement[] = [
              // The old row becomes a tombstone that keeps its children. A child
              // primary key may belong to exactly one record and can never be
              // re-pointed at the replacement: the server reads that as
              // `bad_frame` and refuses the whole batch (SYNC-V2 §10.3), which
              // leaves the flip unsendable and every later record behind it.
              // Keeping the children also keeps what the tombstone sold.
              {
                sql: `UPDATE records SET
                    record_deleted_at = max($1, record_updated_at + 1),
                    record_updated_at = max($1, record_updated_at + 1), record_sync_at = NULL
                  WHERE record_id = $2`,
                bindings: [now, id],
              },
            ];

            // The old movement is undone by *appending* to the journal, never by
            // rewriting it: `product_events` is append-only on the wire, so an
            // event edited in place there is a `noop` and the stock never moves
            // on any till but this one.
            //
            // `lots` tracks what each lot will hold once this batch lands, so the
            // receipt half below is planned against the reversed state: a flip is
            // a delete and a re-entry, in one transaction.
            const lots = new Map<string, StockLot[]>();
            let productTouched = events.length > 0;
            function lotsOf(productId: string): Effect.Effect<StockLot[], RecordError> {
              return Effect.gen(function* () {
                const planned = lots.get(productId);
                if (planned !== undefined) return planned;
                const rows = yield* readLots(productId);
                lots.set(productId, rows);
                return rows;
              });
            }

            for (const event of events) {
              statements.push({
                sql: `INSERT INTO product_events (
                    product_event_id, product_event_created_at, product_event_sync_at,
                    product_event_value, product_event_capital, product_id, stock_id,
                    record_id, product_event_note
                  ) VALUES ($1, $2, NULL, $3, $4, $5, $6, NULL, $7)`,
                bindings: [
                  generateId(),
                  now,
                  -event.product_event_value,
                  event.product_event_capital,
                  event.product_id,
                  event.stock_id,
                  MIRROR_NOTE,
                ],
              });
              if (event.stock_id === null) continue;
              statements.push({
                sql: `UPDATE stocks SET stock_value = stock_value - $1, stock_updated_at = $2
                       WHERE stock_id = $3 AND stock_deleted_at IS NULL`,
                bindings: [event.product_event_value, now, event.stock_id],
              });
              statements.push(touchProduct(event.product_id, now));
              const planned = yield* lotsOf(event.product_id);
              const index = planned.findIndex((lot) => lot.id === event.stock_id);
              if (index >= 0) {
                planned[index] = {
                  ...planned[index]!,
                  value: planned[index]!.value - event.product_event_value,
                };
              }
            }

            // A line written before the journal existed carries its movement in
            // `stocks` and in the listing only, so it is reversed from the
            // listing — the same repair a delete does.
            const journaled = new Set(events.map((event) => event.product_id));
            const moves = yield* db
              .selectMany<MoveRow>(SELECT_MOVES, [id])
              .pipe(Effect.mapError(dbErrorToRecordError));
            const legacy = yield* legacyReversal(moves, record.record_mode, journaled, now);
            statements.push(...legacy.statements);
            if (legacy.statements.length > 0) productTouched = true;
            for (const [productId, planned] of legacy.lots) lots.set(productId, planned);

            // The replacement: every business column carried over, the mode
            // flipped, the dates left where they were (the day the shop paid is a
            // fact about this money, not about when it was filed), and a fresh
            // clock so the flip is what `record_updated_at` says it is.
            //
            // `record_pair_id` stays empty on both rows: a flip is a correction of
            // the tombstone, not a `dual` twin, and a pair would make voiding one
            // void the other as well.
            statements.push({
              sql: `INSERT INTO records (
                  record_id, record_created_at, record_paid_at, record_rounding,
                  record_credit_at, record_cashier, record_mode, record_pay,
                  record_note, record_fix, record_customer_name,
                  record_customer_phone, record_supplier_id, record_supplier_name,
                  record_sub_total, record_total, record_flag, record_updated_at,
                  record_sync_at, record_deleted_at, record_pair_id
                )
                SELECT
                  $1, record_created_at, record_paid_at, record_rounding,
                  record_credit_at, record_cashier, $2, record_pay,
                  record_note, record_fix, record_customer_name,
                  record_customer_phone, record_supplier_id, record_supplier_name,
                  record_sub_total, record_total, record_flag, $3, NULL, NULL, NULL
                FROM records WHERE record_id = $4`,
              bindings: [newId, mode, now, id],
            });

            // Children are copied under keys of their own. Re-pointing the old rows
            // would steal a primary key from the record the server already knows,
            // and the tombstone would come back without the lines it sold.
            const portionIds = new Map<string, string>();
            const portionEvents = new Map<string, string | null>();
            for (const portion of listings) {
              portionIds.set(portion.record_listing_id, generateId());
              const productId = portion.product_id;
              const pcs = portion.record_listing_qty;
              if (productId === null || pcs <= 0) {
                portionEvents.set(portion.record_listing_id, null);
                continue;
              }
              productTouched = true;

              const planned = yield* lotsOf(productId);
              if (becomesPurchase) {
                // A purchase earns the units back at the cost the line carries.
                const received = receiveAtCapital(
                  productId,
                  planned,
                  { pcs, capital: portion.record_listing_capital },
                  now,
                  record.record_fix,
                  newId,
                );
                statements.push(...received.statements);
                lots.set(productId, received.lots);
                portionEvents.set(portion.record_listing_id, received.eventId);
                continue;
              }
              if (planned.length === 0) {
                // No lot at all: open one already carrying the oversold quantity,
                // which is what a fresh sale does.
                const received = receivePortion(productId, { value: -pcs, capital: 0 }, now, newId);
                statements.push(...received.statements);
                lots.set(productId, [{ id: received.stockId, value: -pcs, capital: 0 }]);
                portionEvents.set(portion.record_listing_id, received.eventId);
                continue;
              }
              const drained = drainStatements(productId, planned, pcs, now, "", newId);
              statements.push(...drained.statements);
              lots.set(productId, drained.lots);
              portionEvents.set(portion.record_listing_id, drained.portions[0]?.eventId ?? null);
            }

            for (const portion of listings) {
              statements.push(
                insertPortion({
                  id: portionIds.get(portion.record_listing_id)!,
                  groupId: portion.record_listing_group_id,
                  recordId: newId,
                  productEventId: portionEvents.get(portion.record_listing_id) ?? null,
                  productId: portion.product_id,
                  name: portion.record_listing_name,
                  kind: portion.record_listing_kind,
                  unit: portion.record_listing_unit,
                  price: portion.record_listing_price,
                  qty: portion.record_listing_qty,
                  capital: portion.record_listing_capital,
                  total: portion.record_listing_total,
                }),
              );
            }
            // A discount hangs off its listing, so it follows the copy and keeps
            // the `discount_group_id` the read model regroups by.
            for (const discount of discountRows) {
              const listingId = portionIds.get(discount.record_listing_id);
              if (listingId === undefined) continue;
              statements.push({
                sql: `INSERT INTO discounts (
                    discount_id, discount_group_id, record_listing_id, discount_kind,
                    discount_value, discount_eff
                  ) VALUES ($1, $2, $3, $4, $5, $6)`,
                bindings: [
                  generateId(),
                  discount.discount_group_id,
                  listingId,
                  discount.discount_kind,
                  discount.discount_value,
                  discount.discount_eff,
                ],
              });
            }
            for (const method of methods) {
              statements.push(insertMethod(newId, method.method_id, method.record_method_pay));
            }
            for (const extra of extras) {
              statements.push({
                sql: `INSERT INTO record_extras (
                    record_extra_id, record_extra_name, record_id, record_extra_value,
                    record_extra_eff, record_extra_kind, record_extra_flag
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                bindings: [
                  generateId(),
                  extra.record_extra_name,
                  newId,
                  extra.record_extra_value,
                  extra.record_extra_eff,
                  extra.record_extra_kind,
                  extra.record_extra_flag,
                ],
              });
            }
            for (const picture of images) {
              statements.push({
                sql: `INSERT INTO record_images (
                    record_image_id, record_image_order, record_image_name,
                    record_image_mime, record_id
                  ) VALUES ($1, $2, $3, $4, $5)`,
                bindings: [
                  generateId(),
                  picture.record_image_order,
                  picture.record_image_name,
                  picture.record_image_mime,
                  newId,
                ],
              });
            }

            yield* commit(statements, {
              product: productTouched,
              activity: {
                action: "record.mode_change",
                entity: "record",
                entityId: id,
                entityLabel: recordLabel(
                  record.record_mode,
                  recordGrandTotal(record),
                  record.record_fix,
                ),
                detail: {
                  from: record.record_mode,
                  to: mode,
                  fromId: id,
                  newId,
                },
              },
            });
            yield* bumpRevision();
            // Only the products this flip moved can be stale, and a flip touches a
            // handful — a full catalogue re-read here would put an O(catalogue)
            // scan between the click and the page.
            yield* refreshProductsFor(lots.keys());
            return newId;
          });
        },
      },
      delete: {
        byId(id) {
          return Effect.gen(function* () {
            const active = yield* db
              .selectMany<{
                record_mode: RecordMode;
                record_pair_id: string | null;
                record_total: number;
                record_rounding: number;
                record_fix: number;
                line_count: number;
              }>(
                `SELECT record_mode, record_pair_id, record_total, record_rounding, record_fix,
                        (SELECT COUNT(DISTINCT rl.record_listing_group_id)
                           FROM record_listings rl WHERE rl.record_id = records.record_id) AS line_count
                   FROM records
                   WHERE record_id = $1 AND record_deleted_at IS NULL`,
                [id],
              )
              .pipe(Effect.mapError(dbErrorToRecordError));
            // Soft delete is idempotent: a second attempt must not undo the
            // compensation events written for a legacy record on the first one.
            if (active.length === 0) return;
            const header = active[0];

            const pairId = header.record_pair_id;

            // The sale's pictures, read while the rows are still live. A voided
            // record stops owning them (`refs.sql` joins `records` for exactly
            // this), so they have to be released *after* the tombstone — and the
            // names have to be known before it, because afterwards the only rows
            // naming those files answer zero to a question nobody asks.
            //
            // The twin is included: it is tombstoned in the same statement batch,
            // so a picture only the twin names would otherwise leak forever.
            const pictures = yield* db
              .selectMany<{ record_image_name: string }>(
                `SELECT record_image_name FROM record_images
                  WHERE record_id = $1 OR ($2 IS NOT NULL AND record_id = $2)`,
                [id, pairId],
              )
              .pipe(Effect.mapError(dbErrorToRecordError));

            const now = Date.now();
            const statements: Statement[] = [
              {
                sql: `UPDATE records SET
                    record_deleted_at = max($1, record_updated_at + 1),
                    record_updated_at = max($1, record_updated_at + 1), record_sync_at = NULL
                  WHERE record_id = $2`,
                bindings: [now, id],
              },
              {
                // The journal rows stay and are tombstoned (§5.3, §6.3): the wire
                // cannot delete an event, and `stocks` is a fold of this table, so
                // a row erased here is a row another till keeps counting. The
                // tombstone travels like any other change, and every device's fold
                // stops counting it — see `rebuildStockStatements`.
                sql: `UPDATE product_events SET
                    product_event_deleted_at = $1, product_event_sync_at = NULL
                  WHERE record_id = $2 AND product_event_deleted_at IS NULL`,
                bindings: [now, id],
              },
            ];
            const journaled = yield* db
              .selectMany<{ product_id: string }>(SELECT_JOURNALED_PRODUCTS, [id])
              .pipe(Effect.mapError(dbErrorToRecordError));

            // The twin goes with its sale. It carries no listings and no stock
            // events, so soft-deleting the row is the whole reversal — what
            // must not happen is a `dual` charge surviving as a stray expense
            // after the sale it belongs to was voided.
            if (pairId !== null) {
              statements.push({
                sql: `UPDATE records SET
                    record_deleted_at = max($1, record_updated_at + 1),
                    record_updated_at = max($1, record_updated_at + 1), record_sync_at = NULL
                  WHERE record_id = $2 AND record_deleted_at IS NULL`,
                bindings: [now, pairId],
              });
            }
            const journaledProducts = new Set(journaled.map((row) => row.product_id));
            const touched = yield* touchedLots(id);
            for (const lot of touched) {
              statements.push(...restoreLot(lot, now));
            }

            // Before record-linked stock events existed, the inventory movement
            // was baked into `stocks` and could not be found by the replay above.
            // Reverse those lines from their listings — a purchase cannot be
            // removed if its units have already been consumed.
            const moves = yield* db
              .selectMany<MoveRow>(SELECT_MOVES, [id])
              .pipe(Effect.mapError(dbErrorToRecordError));
            const legacy = yield* legacyReversal(moves, active[0].record_mode, journaledProducts, now);
            statements.push(...legacy.statements);
            const productTouched =
              journaled.length > 0 || touched.length > 0 || legacy.statements.length > 0;

            const total = recordGrandTotal(header);
            yield* commit(statements, {
              product: productTouched,
              activity: {
                action: "record.delete",
                entity: "record",
                entityId: id,
                entityLabel: recordLabel(header.record_mode, total, header.record_fix),
                detail: {
                  total,
                  mode: header.record_mode,
                  lines: Number(header.line_count),
                },
              },
            });
            yield* bumpRevision();
            // The tombstone is in, so the sale no longer counts in `refs.sql`. A
            // picture another row still names — a product photo, a cart's copy —
            // survives: `release` is a count, not an unlink. One that nothing else
            // names goes, and cannot come back: the byte channel covers `images`
            // only, so a receipt's photo is never downloaded again.
            for (const picture of pictures) {
              yield* images.release(picture.record_image_name).pipe(
                Effect.catchAll((error) =>
                  Effect.sync(() =>
                    log.error(`record: gagal menghapus berkas gambar: ${error.message}`),
                  ),
                ),
              );
            }
            // The record moved stock, so the product aggregate is stale. This
            // runs after the transaction, so a failure here means the delete
            // committed but the cached stock is behind.
            yield* refreshProducts();
          });
        },
      },
      /**
       * Re-reads every queried record page.
       *
       * The record service holds no row cache — pages read SQL and re-run on the
       * `revision` counter — so a merge that wrote records from the server only
       * has to bump that counter. Sync calls this after the record group commits.
       */
      refresh: () => bumpRevision(),
    };
  }),
);
