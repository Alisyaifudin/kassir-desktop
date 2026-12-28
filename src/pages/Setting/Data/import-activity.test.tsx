import { beforeEach, describe, expect, test } from "bun:test";
import { render, waitFor } from "@testing-library/react";
import { freshTill } from "~/integration/till-harness";
import { Selected as ProductSelected } from "./ProductUpload/z-Selected";
import { Selected as RecordSelected } from "./RecordUpload/z-Selected";
import type { ProductImport } from "./ProductUpload/util-validate-product";
import type { RecordImport } from "./RecordUpload/util-validate-record";

/**
 * The Settings → Data imports run through the real services over the real
 * schema: the whole batch is wrapped in `activity.suppress` so only the one
 * `data.import` summary lands, never one row per product/record.
 */
type ActivityRow = { action: string; detail: string | null };

let db: Awaited<ReturnType<typeof freshTill>>["db"];

beforeEach(async () => {
  db = (await freshTill()).db;
});

function lastRowId(): number {
  const row = db.query("SELECT COALESCE(MAX(rowid), 0) AS id FROM activity").get() as {
    id: number;
  };
  return row.id;
}

function activityRowsAfter(rowId: number): ActivityRow[] {
  return db
    .query("SELECT action, detail FROM activity WHERE rowid > ? ORDER BY rowid")
    .all(rowId) as ActivityRow[];
}

const product = (name: string): ProductImport => ({
  name,
  note: "",
  listings: [{ name, price: 1000, unit: 1, kind: "", code: "K1" }],
  stocks: [{ value: 5, capital: 500 }],
  properties: [],
});

const record: RecordImport = {
  paidAt: 10_000,
  rounding: 0,
  isCredit: false,
  cashier: "Kasir",
  mode: "incoming",
  pay: 10_000,
  note: "",
  fix: 0,
  customer: { name: "", phone: "" },
  subTotal: 10_000,
  total: 10_000,
  methods: [{ methodId: "1000", pay: 10_000 }],
  listings: [
    {
      listingId: null,
      name: "Kopi",
      kind: "retail",
      price: 10_000,
      qty: 1,
      capital: 5_000,
      total: 10_000,
      discounts: [],
    },
  ],
  extras: [],
};

describe("Settings Data import activity", () => {
  test("a product file emits one data.import and no per-product rows", async () => {
    const data = { name: "produk.json", products: [product("Kopi"), product("Teh")] };
    const onRemove = () => {};
    const before = lastRowId();
    render(<ProductSelected data={data} onRemove={onRemove} />);

    await waitFor(() => expect(activityRowsAfter(before)).toHaveLength(1));
    const rows = activityRowsAfter(before);
    expect(rows[0]!.action).toBe("data.import");
    expect(JSON.parse(rows[0]!.detail!)).toEqual({
      kind: "product",
      imported: 1,
      skipped: 1,
      failed: 0,
      file: "produk.json",
    });
  });

  test("a record file emits one data.import with its date range", async () => {
    const data = { name: "riwayat.json", records: [record] };
    const onRemove = () => {};
    const before = lastRowId();
    render(<RecordSelected data={data} onRemove={onRemove} />);

    await waitFor(() => expect(activityRowsAfter(before)).toHaveLength(1));
    const rows = activityRowsAfter(before);
    expect(rows[0]!.action).toBe("data.import");
    expect(JSON.parse(rows[0]!.detail!)).toEqual({
      kind: "record",
      imported: 1,
      skipped: 0,
      failed: 0,
      file: "riwayat.json",
      from: 10_000,
      to: 10_000,
    });
  });
});
