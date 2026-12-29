import { describe, expect, test } from "bun:test";
import type { ActivityRow } from "~/services/activity";
import { ACTIVITY_ACTION_DEFS } from "~/services/activity/actions";
import {
  activityActor,
  activityDetails,
  activityDiff,
  activityGroupLabel,
  activityPhrase,
  formatActivityBytes,
  formatRupiah,
  renderActivity,
} from "./activity";

function row(overrides: Partial<ActivityRow> = {}): ActivityRow {
  return {
    id: "a1",
    at: 1_700_000_000_000,
    actorId: "c1",
    actorName: "Budi",
    actorRole: "admin",
    action: "category.create",
    entity: "category",
    entityId: "cat-1",
    entityLabel: "Minuman",
    outcome: "ok",
    detail: { name: "Minuman" },
    deviceId: "dev-1",
    source: "ui",
    ...overrides,
  };
}

describe("renderActivity", () => {
  test("every registry action renders a non-empty sentence with the actor", () => {
    for (const def of ACTIVITY_ACTION_DEFS) {
      const rendered = renderActivity(row({ action: def.key, detail: {} }));
      expect(rendered.title.length).toBeGreaterThan(0);
      expect(rendered.title.startsWith("Budi ")).toBe(true);
      expect(rendered.actor).toBe("Budi");
    }
  });

  test("sale sentence keeps the numeric summary", () => {
    const rendered = renderActivity(
      row({
        action: "record.sale",
        entity: "record",
        entityLabel: "STR-001",
        detail: {
          total: 45000,
          rounding: 0,
          method: "cash",
          lines: 3,
          items: [{ name: "Kopi", qty: 3, price: 15000 }],
        },
      }),
    );
    expect(rendered.title).toBe("Budi mencatat penjualan Rp 45.000 (3 barang, Tunai)");
  });

  test("money entry keeps the balance and adds the delta only for a change pocket", () => {
    const absolute = renderActivity(
      row({
        action: "money_entry.create",
        entity: "money_entry",
        entityLabel: "Kas",
        detail: { pocket: "Kas", value: 10_000, note: "awal", timestamp: 100 },
      }),
    );
    expect(absolute.title).toBe("Budi mencatat uang Rp 10.000 di Kas (awal)");
    expect(absolute.details.find((entry) => entry.label === "Selisih")).toBeUndefined();

    const change = renderActivity(
      row({
        action: "money_entry.create",
        entity: "money_entry",
        entityLabel: "Kas",
        detail: { pocket: "Kas", value: 10_000, delta: 5_000, note: "awal", timestamp: 100 },
      }),
    );
    expect(change.title).toBe("Budi mencatat uang Rp 10.000 (selisih +Rp 5.000) di Kas (awal)");
    expect(change.details.find((entry) => entry.label === "Selisih")?.value).toBe("+Rp 5.000");

    const drop = renderActivity(
      row({
        action: "money_entry.create",
        entity: "money_entry",
        entityLabel: "Kas",
        detail: { pocket: "Kas", value: 7_500, delta: -2_500, note: "", timestamp: 100 },
      }),
    );
    expect(drop.title).toBe("Budi mencatat uang Rp 7.500 (selisih -Rp 2.500) di Kas");
    expect(drop.details.find((entry) => entry.label === "Selisih")?.value).toBe("-Rp 2.500");
  });

  test("system and sync actors fall back to readable names", () => {
    expect(activityActor({ actorName: null, source: "system" })).toBe("Sistem");
    expect(activityActor({ actorName: null, source: "sync" })).toBe("Sinkronisasi");
    expect(activityActor({ actorName: "  ", source: "ui" })).toBe("Sistem");
    expect(activityActor({ actorName: "budi santoso", source: "ui" })).toBe("Budi Santoso");
  });

  test("activityPhrase drops the actor prefix and keeps the action phrase", () => {
    const rendered = renderActivity(
      row({ action: "category.create", detail: { name: "Minuman" } }),
    );
    expect(rendered.title).toBe("Budi menambahkan kategori Minuman");
    expect(activityPhrase(rendered)).toBe("menambahkan kategori Minuman");
    expect(activityPhrase({ actor: "Budi", title: "tanpa awalan aktor" })).toBe(
      "tanpa awalan aktor",
    );
  });

  test("server sync changes render as Sinkronisasi with the entity and diff", () => {
    const change = renderActivity(
      row({
        action: "sync.entity_change",
        actorId: null,
        actorName: null,
        actorRole: null,
        source: "sync",
        entity: "product",
        entityId: "p1",
        entityLabel: "Kopi Susu",
        detail: {
          group: "product",
          operation: "update",
          seq: 9,
          changes: { product_name: { from: "Kopi", to: "Kopi Susu" } },
        },
      }),
    );
    expect(change.title).toBe("Sinkronisasi menerima perubahan produk Kopi Susu dari server");
    expect(change.diff).toEqual([
      { field: "product_name", label: "product_name", from: "Kopi", to: "Kopi Susu" },
    ]);

    const blob = renderActivity(
      row({
        action: "sync.blob_change",
        actorId: null,
        actorName: null,
        actorRole: null,
        source: "sync",
        entity: "image",
        entityId: "img1",
        entityLabel: "img1.png",
        detail: { kind: "image", version: 1000, sha256: "abc", bytes: 128, outcome: "downloaded" },
      }),
    );
    expect(blob.title).toBe("Sinkronisasi mengunduh gambar img1.png dari server");
  });

  test("failed login uses the attempted account name and reason", () => {
    const rendered = renderActivity(
      row({
        action: "auth.login_failed",
        actorId: null,
        actorName: "sinta",
        source: "ui",
        outcome: "failed",
        detail: { reason: "Kata sandi salah" },
      }),
    );
    expect(rendered.title).toBe("Sinta gagal masuk (Kata sandi salah)");
    expect(rendered.reason).toBe("Kata sandi salah");
  });

  test("unknown action falls back instead of hiding", () => {
    const rendered = renderActivity(
      row({ action: "future.unknown_action", actorName: null, source: "system", detail: null }),
    );
    expect(rendered.title).toBe("Sistem melakukan future.unknown_action");
    expect(rendered.diff).toEqual([]);
    expect(rendered.details).toEqual([]);
  });

  test("archive sentence renders the action count and date range", () => {
    const from = Date.UTC(2026, 9, 1, 0, 0, 0);
    const to = Date.UTC(2026, 9, 26, 0, 0, 0);
    const rendered = renderActivity(
      row({
        action: "activity.archive",
        entity: "activity_archive",
        entityLabel: "aktivitas.sqlite",
        detail: { from, to, count: 42, path: "C:/arsip/aktivitas.sqlite", bytes: 2048 },
      }),
    );
    expect(rendered.title).toContain("mengarsipkan 42 aktivitas");
    expect(rendered.details.some((entry) => entry.label === "Lokasi")).toBe(true);
    expect(rendered.details.some((entry) => entry.value === "2 KB")).toBe(true);
  });

  test("malformed detail never crashes any action", () => {
    for (const def of ACTIVITY_ACTION_DEFS) {
      for (const detail of [null, "broken", 42, [], { changes: "nope" }]) {
        const rendered = renderActivity(row({ action: def.key, detail }));
        expect(rendered.title.length).toBeGreaterThan(0);
        expect(Array.isArray(rendered.diff)).toBe(true);
        expect(Array.isArray(rendered.details)).toBe(true);
      }
    }
  });
});

describe("activityDiff", () => {
  test("extracts formatted before/after rows from changes", () => {
    const diff = activityDiff(
      {
        changes: {
          name: { from: "Kopi", to: "Kopi Susu" },
          note: { from: null, to: "Baru" },
        },
      },
      "product.update",
    );
    expect(diff).toEqual([
      { field: "name", label: "Nama", from: "Kopi", to: "Kopi Susu" },
      { field: "note", label: "Catatan", from: "—", to: "Baru" },
    ]);
  });

  test("formats money, dates, payment lists and product kinds by field", () => {
    const product = activityDiff(
      {
        changes: {
          price: { from: 10000, to: 12500 },
          kind: { from: "retail", to: "wholesale" },
        },
      },
      "product.listing_update",
    );
    expect(product).toEqual([
      { field: "price", label: "Harga", from: "Rp 10.000", to: "Rp 12.500" },
      { field: "kind", label: "Jenis", from: "Ecer", to: "Grosir" },
    ]);

    const payment = activityDiff(
      {
        changes: {
          payment: {
            from: [{ method: "cash", pay: 50000 }],
            to: [
              { method: "cash", pay: 20000 },
              { method: "qris", pay: 30000 },
            ],
          },
        },
      },
      "record.payment_update",
    );
    expect(payment[0]?.from).toBe("Tunai Rp 50.000");
    expect(payment[0]?.to).toBe("Tunai Rp 20.000, QRIS Rp 30.000");

    const date = activityDiff(
      {
        changes: {
          paidAt: { from: 1_700_000_000_000, to: 1_700_100_000_000 },
        },
      },
      "record.date_update",
    );
    expect(date[0]?.from).not.toBe(String(1_700_000_000_000));
    expect(date[0]?.from).toContain("2023");
  });

  test("handles top-level category and mode diffs", () => {
    expect(
      activityDiff({ from: ["Minuman"], to: ["Minuman", "Snack"] }, "product.categories_update"),
    ).toEqual([
      { field: "categories", label: "Kategori", from: "Minuman", to: "Minuman, Snack" },
    ]);
    expect(activityDiff({ from: "incoming", to: "outcoming" }, "record.mode_change")).toEqual([
      { field: "mode", label: "Mode", from: "Masuk", to: "Keluar" },
    ]);
  });

  test("missing or malformed detail yields no rows", () => {
    expect(activityDiff(null)).toEqual([]);
    expect(activityDiff(undefined)).toEqual([]);
    expect(activityDiff("text")).toEqual([]);
    expect(activityDiff({ changes: null })).toEqual([]);
    expect(activityDiff({ changes: [] })).toEqual([]);
    expect(activityDiff({ changes: { name: "bukan diff" } }, "product.update")).toEqual([
      { field: "name", label: "Nama", from: "—", to: "bukan diff" },
    ]);
  });
});

describe("activityDetails", () => {
  test("summarizes create payloads and hides reason/changes duplicates", () => {
    const details = activityDetails(
      {
        name: "Kopi Susu",
        note: "Manis",
        listings: [{ name: "Cup", price: 15000, unit: "pcs" }],
        stock: { value: 10, capital: 5000 },
        categories: ["Minuman"],
      },
      "product.create",
    );
    const labels = details.map((entry) => entry.label);
    expect(labels).toContain("Nama");
    expect(labels).toContain("Satuan");
    expect(details.find((entry) => entry.label === "Nama")?.value).toBe("Kopi Susu");
    expect(details.find((entry) => entry.label === "Satuan")?.value).toContain("Rp 15.000");
    expect(details.find((entry) => entry.label === "Stok")?.value).toContain("Rp 5.000");
  });

  test("malformed detail returns an empty summary", () => {
    expect(activityDetails(null)).toEqual([]);
    expect(activityDetails("oops")).toEqual([]);
  });
});

describe("formatters", () => {
  test("rupiah and bytes use Indonesian separators", () => {
    expect(formatRupiah(45000)).toBe("Rp 45.000");
    expect(formatRupiah(-2500)).toBe("-Rp 2.500");
    expect(formatActivityBytes(2048)).toBe("2 KB");
    expect(formatActivityBytes(1024 * 1024 * 3.2)).toBe("3,2 MB");
  });

  test("group labels come from the registry", () => {
    expect(activityGroupLabel("record")).toBe("Transaksi");
    expect(activityGroupLabel("archive")).toBe("Arsip");
    expect(activityGroupLabel("unknown")).toBe("unknown");
  });
});
