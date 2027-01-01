import { Effect, Context, Data, Stream } from "effect";
import type { NotFound } from "~/lib/effect-error";
import type { MethodKind, ValueKind } from "~/lib/constants";

export type { ValueKind };

export class RecordError extends Data.TaggedError("RecordError")<{ message: string }> {}

/**
 * `records.record_flag` bit 0: a hand-typed adjustment (the `/transaction`
 * screen), not a sale or purchase of goods. Such a record carries extras and no
 * listings, and moves no stock, so every stock/report read that assumes "a
 * record sold something" has to skip it.
 */
export const RECORD_FLAG_ADJUSTMENT = 0b1;

/** A hand-typed record: extras only, one payment, no goods. */
export type RecordAdjustmentInput = {
  mode: RecordMode;
  cashier: string;
  note: string;
  methodId: string;
  /** A line is an `Extra` of kind `number`; `eff` is its value. */
  extras: { name: string; value: number }[];
};

/**
 * Which way money moved — the opposite of which way goods moved. `incoming` is a
 * sale (penjualan: money in, stock consumed); `outcoming` is a purchase
 * (pembelian: money out, stock received). Read stock code against that inversion,
 * not against the names.
 */
export type RecordMode = "incoming" | "outcoming";

/** Aggregates for one mode over a half-open range `[start, end)`. */
export type RecordSummary = {
  mode: RecordMode;
  /** Number of records in range. */
  count: number;
  /** Sum of grand totals (`record_total + record_rounding`) in range. */
  total: number;
};

export type DiscountKind = "number" | "percent" | "pcs";

export type Discount = {
  id: string;
  kind: DiscountKind;
  value: number;
  eff: number;
};

/**
 * The journal movement a portion caused, read back beside it.
 *
 * An export restores the stock journal rather than replaying FIFO from today's
 * lots, so the portion has to carry the event itself: its time, its signed delta
 * and the lot it moved. `id` is the event's own key, which makes a re-import of
 * the same file append the row once (the journal is append-only).
 */
export type RecordListingEvent = {
  id: string;
  createdAt: number;
  /** Signed pcs delta: negative for a sale, positive for a purchase. */
  value: number;
  /** The lot's capital per pcs as the journal states it at this event. */
  capital: number;
  note: string;
};

/** One lot portion of a line — the internal split, never shown as its own row. */
export type RecordListingPortion = {
  id: string;
  /** The journal movement this portion caused; null for a manual/pre-journal line. */
  productEventId: string | null;
  /** The lot the event currently points at; null when unlinked (dangling). */
  stockId: string | null;
  productId: string | null;
  unit: number;
  qty: number;
  capital: number;
  total: number;
  /**
   * The `product_events` row `productEventId` names, joined beside the portion.
   * `null` when the line moved no stock (a manual line) — see `RecordListingEvent`.
   */
  event: RecordListingEvent | null;
};

/**
 * A line as the receipt/detail sees it: the entered line, regrouped from its
 * portions. `qty`/`total` are the sums, `capital` the qty-weighted average, and
 * the discounts are the per-portion copies merged back into one each.
 */
export type RecordListing = {
  id: string;
  productId: string | null;
  name: string;
  kind: string;
  unit: number;
  price: number;
  qty: number;
  capital: number;
  total: number;
  discounts: Discount[];
  /** The internal per-lot rows, oldest first. */
  portions: RecordListingPortion[];
};

export type RecordExtra = {
  id: string;
  name: string;
  value: number;
  eff: number;
  kind: ValueKind;
  /**
   * The catalogue extra's flags as they stood at submit (`extras.extra_flag`).
   * `DUAL_FLAG` marks a charge that also books an extras-only `outcoming` twin.
   */
  flag: number;
};

/** One payment applied to a record; a record may have several (split payment). */
export type RecordMethod = {
  id: string;
  methodId: string;
  pay: number;
  /** Snapshot of the method's internal name, used by the ledger and detail. */
  name: string | null;
  /** Snapshot of the method's public name, used by the receipt. */
  publicName: string | null;
  kind: MethodKind;
};

/** `subTotal` / `total` / `grandTotal` / `change` are derived from `fix`. */
export type Record = {
  id: string;
  /** Immutable creation time. */
  createdAt: number;
  /**
   * The effective date the record belongs to: settlement date when paid,
   * otherwise the credit date, otherwise creation.
   */
  date: number;
  /** Null while an outstanding credit has not been settled. */
  paidAt: number | null;
  /** When the credit was opened; null for a cash record. */
  creditAt: number | null;
  rounding: number;
  /** True only while the credit is still outstanding. */
  isCredit: boolean;
  cashier: string;
  mode: RecordMode;
  pay: number;
  note: string;
  fix: number;
  customer: { name: string; phone: string };
  supplier: { id: string | null; name: string };
  subTotal: number;
  total: number;
  grandTotal: number;
  change: number;
  methods: RecordMethod[];
  updatedAt: number;
  syncAt: number | null;
  deletedAt: number | null;
  /**
   * The other half of a paired record — a sale and the extras-only `outcoming`
   * twin its `dual` charges produced. `null` for every ordinary record. See
   * `RecordMirrorInput`.
   */
  pairId: string | null;
};

export type RecordFull = Record & {
  listings: RecordListing[];
  extras: RecordExtra[];
};

/**
 * An unsettled credit record. `payCredit` stamps `paid_at`, so a record is
 * outstanding exactly while `credit_at` is set and `paid_at` is still null.
 */
export type DebtRecord = {
  id: string;
  /** Effective credit date, kept under `paidAt` for the existing debt views. */
  paidAt: number;
  creditAt: number;
  /** Customer recorded on the credit sale, blank when none was named. */
  customerName: string;
  note: string;
  /** Decimal places `total` is rendered with. */
  fix: number;
  total: number;
};

/**
 * A listing or extra name on a record, used to build the day search index in
 * memory instead of re-querying SQL for every keystroke.
 */
export type RecordLineName = {
  recordId: string;
  kind: "listing" | "extra";
  name: string;
};

/**
 * One listing line with the date and mode of the record it belongs to — the row
 * shape behind the comprehensive search page.
 */
export type ListingHistoryEntry = {
  /** Parent record. */
  recordId: string;
  paidAt: number;
  mode: RecordMode;
  /** The listing line itself. */
  id: string;
  name: string;
  qty: number;
  price: number;
};

/** A capped page of matches plus the full match count for the same filter. */
export type ListingHistoryPage = {
  entries: ListingHistoryEntry[];
  total: number;
};

/**
 * A line the live Pos/Restock cart hands to the record writer. The cart is the
 * editable source; this is the frozen shape the writer needs. `price` is per
 * listing unit, `qty` is in listing units, and `unit` converts them to pcs.
 */
export type RecordDraftListing = {
  listingId: string | null;
  name: string;
  code: string;
  kind: string;
  unit: number;
  price: number;
  qty: number;
  discounts: { kind: DiscountKind; value: number; eff: number }[];
};

export type RecordDraftExtra = {
  name: string;
  value: number;
  eff: number;
  kind: ValueKind;
  /** `extras.extra_flag` at submit; `DUAL_FLAG` is what makes a twin. */
  flag: number;
};

/**
 * The extras-only `outcoming` record a sale commits alongside itself when its
 * cart carried a `dual` extra — the same money seen from the paying-out side.
 *
 * It has no listings, no stock movement and no rounding: its lines are the
 * dual extras and nothing else, so `sub_total`, `total` and `pay` are all the
 * sum of `extras[].eff`. The writer books it with `RECORD_FLAG_ADJUSTMENT`,
 * settles it in cash, and links the pair both ways through
 * `records.record_pair_id` — inside the same transaction as the sale, so one
 * half can never be stored without the other.
 */
export type RecordMirrorInput = {
  mode: RecordMode;
  cashier: string;
  note: string;
  fix: number;
  /** The method the twin is settled with; the caller passes cash. */
  methodId: string;
  extras: RecordDraftExtra[];
};

/**
 * The whole cart commit: the record header, its frozen lines and extras, the
 * payments, and the pending customer. `draftId` is the `tx_records` row the
 * commit deletes in the same transaction.
 */
export type RecordDraftInput = {
  draftId: string;
  paidAt: number | null;
  creditAt: number | null;
  rounding: number;
  cashier: string;
  mode: RecordMode;
  pay: number;
  note: string;
  fix: number;
  customer: { id: string | null; name: string; phone: string };
  supplier: { id: string | null; name: string };
  subTotal: number;
  total: number;
  methods: { methodId: string; pay: number }[];
  listings: RecordDraftListing[];
  extras: RecordDraftExtra[];
  images: { order: number; name: string; mime: "image/png" | "image/jpeg" | "image/webp" }[];
  /**
   * The twin to write in the same commit, when the cart had a `dual` extra.
   * Absent for an ordinary record, and for any mode but `incoming`: a dual
   * charge is a sale-side concept here, so a purchase cart writes one record.
   */
  mirror?: RecordMirrorInput;
};

/**
 * One lot of an exported line, with the journal row it caused.
 *
 * A group line is what the cashier entered; the portions are the lots it drew
 * from (or arrived as). Restoring them, rather than one synthetic portion per
 * line, is what lets an import put the stock journal back exactly as it was.
 *
 * The event is `null` for a portion that moved no stock: a manual line, or one
 * written before the journal reached it. Everything else about the portion is
 * still written, so the line keeps its shape even when nothing moved.
 */
export type RecordImportPortion = {
  unit: number;
  qty: number;
  capital: number;
  total: number;
  event: {
    /** `product_events.product_event_id`: the journal row's whole identity. */
    id: string;
    createdAt: number;
    /** Signed pcs delta: negative for a sale, positive for a purchase. */
    value: number;
    /** The lot's capital per pcs. */
    capital: number;
    note: string;
    productId: string;
    /** The lot the event moved; `null` for a dangling event. */
    stockId: string | null;
  } | null;
};

/**
 * A record as the import file carries it: the full record with no ids of its
 * own. Listings link to the catalog by `listingId`, which is null when the
 * listing is gone (or was never catalogued), and such a line moves no stock.
 *
 * An exported line instead carries its `portions` (one per lot, each with the
 * journal row it caused), and the writer restores those events rather than
 * replaying FIFO — so a downloaded record is a restorable backup, not only its
 * header and money.
 */
export type RecordImport = {
  paidAt: number;
  rounding: number;
  isCredit: boolean;
  cashier: string;
  mode: RecordMode;
  pay: number;
  note: string;
  fix: number;
  customer: { name: string; phone: string };
  supplier?: { id: string | null; name: string };
  subTotal: number;
  total: number;
  methods: { methodId: string; pay: number }[];
  listings: {
    listingId: string | null;
    name: string;
    kind: string;
    price: number;
    qty: number;
    capital: number;
    total: number;
    discounts: { kind: DiscountKind; value: number; eff: number }[];
    /**
     * The per-lot split, when the file came from an export. Present means the
     * journal is restored as it was; absent means the line is written the old
     * way (through the catalog listing, or as a manual line) — see `external`.
     */
    portions?: RecordImportPortion[];
  }[];
  extras: { name: string; value: number; eff: number; kind: ValueKind }[];
};

export class RecordService extends Context.Tag("RecordService")<
  RecordService,
  {
    get: {
      /**
       * Records paid inside `[start, end)`, newest first. `query` narrows to
       * records carrying a listing whose name matches.
       */
      byRange: (start: number, end: number, query?: string) => Effect.Effect<Record[], RecordError>;
      /**
       * The listing and extra names carried by records in `[start, end)`, used by
       * the day list to search in memory rather than re-querying SQL per keystroke.
       */
      lineNames: (start: number, end: number) => Effect.Effect<RecordLineName[], RecordError>;
      byId: (id: string) => Effect.Effect<RecordFull, RecordError | NotFound>;
      /** Unsettled credit records, newest first — the /debt table. */
      debt: () => Effect.Effect<DebtRecord[], RecordError>;
      /**
       * Listing lines matching a product-name search in `[start, end)` for one
       * mode, newest first, capped at `limit` rows. The count of everything that
       * matched comes back alongside, so the page can show progress without
       * pulling the whole result set.
       *
       * A blank `query` returns nothing rather than every sale in the range.
       */
      listingHistory: (input: {
        start: number;
        end: number;
        mode: RecordMode;
        query: string;
        limit: number;
      }) => Effect.Effect<ListingHistoryPage, RecordError>;
      /** Bumps on every write; a queried page re-reads when it changes. */
      revision: Stream.Stream<number, RecordError>;
    };
    add: {
      /**
       * Writes a hand-typed record: the extras are its only lines, one method
       * pays the sum of them, and the header carries `RECORD_FLAG_ADJUSTMENT`.
       * No stock moves, because no listing is sold or bought.
       */
      adjustment: (input: RecordAdjustmentInput) => Effect.Effect<string, RecordError>;
      /**
       * Writes a record that was made elsewhere, under a new id. A sale takes its
       * stock FIFO and a purchase arrives as a cost lot, exactly as a live record
       * would. Fails, writing nothing, when a sale's stock cannot cover a line.
       */
      external: (input: RecordImport) => Effect.Effect<void, RecordError>;
      /**
       * Commit a live cart: writes the record and its stock movements, deletes
       * the `tx_records` row that produced it, and returns the new record id.
       * A sale (`incoming`) drains lots oldest-first and may leave the last lot
       * negative; a manual line creates its product and listing too.
       *
       * When `input.mirror` is set, the extras-only `outcoming` twin is written
       * in the same commit, both rows stamped with each other's id in
       * `record_pair_id` — so a sale and its twin are one unit of work.
       */
      draft: (input: RecordDraftInput) => Effect.Effect<string, RecordError>;
    };
    count: {
      summary: (start: number, end: number) => Effect.Effect<RecordSummary[], RecordError>;
    };
    /**
     * Every write bumps the revision, so a queried page re-reads without being
     * told to. `mode` and `delete` also move stock, which the product
     * aggregate is then asked to re-read.
     */
    set: {
      paidAt: (id: string, paidAt: number | null) => Effect.Effect<void, RecordError>;
      /** Changes the credit date; only meaningful on a credit record. */
      creditAt: (id: string, creditAt: number) => Effect.Effect<void, RecordError>;
      note: (id: string, note: string) => Effect.Effect<void, RecordError>;
      /**
       * Rewrites one line's recorded cost — the escape hatch for a `modal` that
       * was entered with the wrong figure (a purchase booked at 2.327.000 for a
       * 100.000 card, inherited by every sale that drew from its lot, which then
       * read as a loss of 2,2 juta a line).
       *
       * `listingId` is the line as the page shows it (its group id). A sale can
       * be several rows, one per lot it drew from; the figure is a cost per
       * listing unit, so every portion of the line takes it.
       *
       * It rewrites the listing's own snapshot and nothing else: the stock lot
       * and its `product_events` keep their capital, so today's stock value and
       * every future sale are untouched. The record's margin is repaired, the lot
       * is not — that is a different repair, in the stock journal.
       *
       * `reason` is appended to the record's note. A financial figure rewritten
       * in place has to say who rewrote it and why; afterwards nothing on the
       * record would distinguish a corrected cost from an original one.
       */
      lineCapital: (
        id: string,
        listingId: string,
        input: { capital: number; reason: string; by: string },
      ) => Effect.Effect<void, RecordError>;
      /**
       * Replaces the payments applied to the record: every `record_methods` row
       * is rewritten from `payments`, so a method can be re-filed, an amount
       * restated, or the split itself added to and trimmed in one save.
       * `record_pay` is re-cached from the new sum; the totals are untouched.
       *
       * The sum must cover the grand total, and an outstanding credit is refused
       * — it has no tendered money yet; `payCredit` settles it.
       */
      payment: (
        id: string,
        payments: { methodId: string; pay: number }[],
      ) => Effect.Effect<void, RecordError>;
      /**
       * Replaces the record with a copy of it in the other mode. The old row is
       * soft-deleted and keeps its children; the copy gets children of its own,
       * with new primary keys — a child key may belong to exactly one record, so
       * re-pointing the old ones would make every push of the record group
       * `bad_frame`. The stock movement is reversed by appending to the journal
       * (never by editing it: `product_events` is append-only on the wire) and
       * then booked in the other direction. Returns the new record id.
       */
      mode: (id: string, mode: RecordMode) => Effect.Effect<string, RecordError>;
      /** Opens a credit on the record: nothing tendered, nothing rounded. */
      toCredit: (id: string) => Effect.Effect<void, RecordError>;
      /**
       * Settles a credit record and stamps it as paid now. `rounding` is the
       * rounding that goes with the settlement, not the purchase's own.
       */
      payCredit: (
        id: string,
        input: { pay: number; rounding: number },
      ) => Effect.Effect<void, RecordError>;
    };
    delete: {
      /**
       * Soft-deletes the record and reverses the stock movement it caused.
       *
       * The reversal is a **tombstone on the journal**, not a delete: the rows the
       * record wrote stay (the wire cannot remove an event, and `stocks` is a fold
       * of that journal, so a row erased here is a movement another till keeps
       * counting) and gain `product_event_deleted_at`, dirty so the tombstone is
       * pushed. The fold, the cost statement and the product page then count live
       * events only.
       *
       * A paired record takes its twin with it: undoing a sale must not leave the
       * extras-only `outcoming` half behind as a stray expense.
       */
      byId: (id: string) => Effect.Effect<void, RecordError>;
    };
    /**
     * Re-reads every queried page (bumps the `revision` counter). Sync calls this
     * after it merged records from the server, since it writes SQL directly.
     */
    refresh: () => Effect.Effect<void>;
  }
>() {}
