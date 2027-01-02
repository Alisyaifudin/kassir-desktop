import type { ActivityRow } from "~/services/activity";
import { ACTIVITY_GROUPS, type ActivityGroup } from "~/services/activity/actions";
import { METHOD_NAMES, MODE_NAMES, getProductKind } from "~/lib/constants";
import { formatDate, formatTime } from "~/lib/date";
import { capitalize } from "~/lib/utils";

const NUMBER_ID = new Intl.NumberFormat("id-ID");
const RUPIAH_ID = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** Money in the app's own format: `Rp 45.000`. */
export function formatRupiah(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value < 0 ? "-" : "";
  return `${sign}Rp ${RUPIAH_ID.format(Math.abs(value))}`;
}

/** A movement's money, with the leading `+` a rise needs: `+Rp 5.000`. */
function formatDeltaRupiah(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return value > 0 ? `+${formatRupiah(value)}` : formatRupiah(value);
}

/** A readable local date and time: `26 Oktober 2026 14:05`. */
export function formatActivityDateTime(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  return `${formatDate(ms, "long")} ${formatTime(ms, "short")}`;
}

/** Bytes as the backup/arhive screens say them: `3,2 MB`. */
export function formatActivityBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "—";
  const abs = Math.abs(bytes);
  if (abs < 1024) return `${NUMBER_ID.format(bytes)} B`;
  const kb = abs / 1024;
  const roundedKb = Math.round(kb);
  const sign = bytes < 0 ? "-" : "";
  if (roundedKb < 1024) return `${sign}${NUMBER_ID.format(roundedKb)} KB`;
  return `${sign}${(kb / 1024).toFixed(1).replace(".", ",").replace(",0", "")} MB`;
}

const ROLE_LABEL: Record<string, string> = { admin: "Admin", user: "Kasir" };

export function activityRoleLabel(role: string): string {
  return ROLE_LABEL[role] ?? role;
}

export function activityMethodLabel(method: string): string {
  return (METHOD_NAMES as Record<string, string>)[method] ?? method;
}

export function activityModeLabel(mode: string): string {
  return (MODE_NAMES as Record<string, string>)[mode] ?? mode;
}

export function activityGroupLabel(group: ActivityGroup | string): string {
  return ACTIVITY_GROUPS.find((entry) => entry.id === group)?.label ?? group;
}

const SOURCE_LABEL: Record<string, string> = {
  ui: "Aplikasi",
  system: "Sistem",
  sync: "Sinkronisasi",
};

export function activitySourceLabel(source: string): string {
  return SOURCE_LABEL[source] ?? source;
}

/** The reader-facing snapshot of who wrote the row. Null actors fall back to
 * their source so a system/sync write never renders an empty actor. */
export function activityActor(row: Pick<ActivityRow, "actorName" | "source">): string {
  const name = typeof row.actorName === "string" ? row.actorName.trim() : "";
  if (name !== "") return capitalize(name);
  return row.source === "sync" ? "Sinkronisasi" : "Sistem";
}

export type ActivityDiffRow = {
  field: string;
  label: string;
  from: string;
  to: string;
};

export type ActivityDetailRow = {
  label: string;
  value: string;
};

export type RenderedActivity = {
  /** Who the sentence starts with: a snapshot name, `Sistem` or `Sinkronisasi`. */
  actor: string;
  /** The full natural-language sentence shown on the row. */
  title: string;
  /** Before/after rows for `detail.changes` (or another documented diff). */
  diff: ActivityDiffRow[];
  /** Key/value summary for creates/deletes (and any non-diff payload). */
  details: ActivityDetailRow[];
  /** A failure reason, when the payload carries one. */
  reason: string | null;
};

const FIELD_LABELS: Record<string, string> = {
  name: "Nama",
  internalName: "Nama internal",
  publicName: "Nama publik",
  note: "Catatan",
  phone: "Telepon",
  role: "Peran",
  policy: "Kebijakan",
  permissions: "Izin",
  kind: "Jenis",
  value: "Nilai",
  delta: "Selisih",
  price: "Harga",
  unit: "Satuan",
  code: "Kode",
  active: "Aktif",
  published: "Diterbitkan",
  header: "Kepala struk",
  footer: "Catatan kaki",
  owner: "Pemilik",
  address: "Alamat",
  showCashier: "Tampilkan kasir",
  width: "Lebar kertas",
  key: "Kunci",
  timestamp: "Waktu",
  payment: "Pembayaran",
  ordering: "Urutan",
  paidAt: "Tanggal bayar",
  creditAt: "Tanggal tempo",
  components: "Komponen",
  extras: "Biaya tambahan",
  capital: "Modal",
  total: "Total",
  count: "Jumlah",
  path: "Lokasi",
  from: "Dari",
  to: "Sampai",
  listing: "Satuan",
  lineId: "Baris",
  reason: "Alasan",
  method: "Metode",
  mode: "Mode",
  lines: "Jumlah baris",
  items: "Barang",
  printedAt: "Waktu cetak",
  bytes: "Ukuran",
  savedBytes: "Ukuran tersimpan",
  sha256: "Sidik SHA-256",
  message: "Pesan",
  baseUrl: "Alamat server",
  group: "Grup",
  operation: "Operasi",
  seq: "Urutan",
  version: "Versi",
  outcome: "Hasil",
  children: "Perubahan anak",
  pulled: "Diunduh",
  pushed: "Diunggah",
  rejected: "Ditolak",
  durationMs: "Durasi",
  source: "Sumber",
  groups: "Grup",
  imported: "Masuk",
  skipped: "Dilewati",
  failed: "Gagal",
  file: "Berkas",
  pocket: "Kantong",
  type: "Tipe",
  added: "Ditambah",
  removed: "Dihapus",
  order: "Urutan",
  stock: "Stok",
  valueKind: "Jenis nilai",
  charge: "Biaya",
  discount: "Diskon",
  rounding: "Pembulatan",
  pay: "Dibayar",
  amount: "Jumlah",
  listings: "Satuan",
  lots: "Lot stok",
  categories: "Kategori",
  productNameId: "Nama produk",
  propertyId: "Properti",
  listingId: "Satuan",
  stockId: "Stok",
  changed: "Berubah",
  fixed: "Tetap",
  reasonText: "Alasan",
};

export function activityFieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() === "" ? undefined : value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return String(value);
  return undefined;
}

function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function has(object: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function formatPayment(value: unknown): string {
  if (!Array.isArray(value)) return formatAny(value);
  if (value.length === 0) return "—";
  return value
    .map((entry) => {
      const rec = asRecord(entry);
      const method = typeof rec.method === "string" ? activityMethodLabel(rec.method) : "?";
      const pay = num(rec.pay);
      return `${method} ${pay === undefined ? formatAny(rec.pay) : formatRupiah(pay)}`;
    })
    .join(", ");
}

function formatItems(value: unknown): string {
  if (!Array.isArray(value)) return formatAny(value);
  if (value.length === 0) return "—";
  return value
    .map((entry) => {
      const rec = asRecord(entry);
      const name = str(rec.name) ?? "?";
      const qty = num(rec.qty ?? rec.quantity);
      const price = num(rec.price);
      const parts = [`${name}${qty === undefined ? "" : ` ×${NUMBER_ID.format(qty)}`}`];
      if (price !== undefined) parts.push(formatRupiah(price));
      return parts.join(" ");
    })
    .join("; ");
}

function formatAny(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value.trim() === "" ? "—" : value;
  if (typeof value === "number") {
    return Number.isFinite(value) ? NUMBER_ID.format(value) : "—";
  }
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    return value.map(formatAny).join(", ");
  }
  const rec = asRecord(value);
  if (has(rec, "method") && has(rec, "pay")) return formatPayment([rec]);
  if (has(rec, "name") && (has(rec, "qty") || has(rec, "quantity"))) return formatItems([rec]);
  const entries = Object.entries(rec);
  if (entries.length === 0) return "—";
  return entries
    .map(([key, entry]) => `${activityFieldLabel(key)}: ${formatNested(key, entry)}`)
    .join(", ");
}

const NESTED_MONEY_KEYS = new Set(["price", "pay", "total", "rounding", "capital", "fee", "cost", "amount", "delta"]);
const NESTED_DATE_KEYS = new Set(["paidAt", "creditAt", "timestamp", "printedAt"]);

/** Formats a value inside a nested object, using its key as a light hint. */
function formatNested(key: string, value: unknown): string {
  const n = num(value);
  if (n !== undefined) {
    if (NESTED_MONEY_KEYS.has(key)) return formatRupiah(n);
    if (NESTED_DATE_KEYS.has(key)) return formatActivityDateTime(n);
    if (key === "bytes" || key === "savedBytes") return formatActivityBytes(n);
  }
  return formatAny(value);
}

type ValueMode =
  | "money"
  | "percent"
  | "date"
  | "bytes"
  | "method"
  | "mode"
  | "role"
  | "productKind"
  | "dataKind"
  | "extraKind"
  | "payment"
  | "items"
  | "components"
  | "list"
  | "text";

function isDateKey(action: string, field: string): boolean {
  if (field === "paidAt" || field === "creditAt" || field === "timestamp" || field === "printedAt") {
    return true;
  }
  if (action === "activity.archive" && (field === "from" || field === "to")) return true;
  if ((action === "data.export" || action === "data.import") && (field === "from" || field === "to")) {
    return true;
  }
  return false;
}

function isMoneyKey(action: string, field: string, detail: Record<string, unknown>): boolean {
  if (field === "price" || field === "total" || field === "pay" || field === "rounding") return true;
  if (field === "capital" || field === "fee" || field === "cost" || field === "amount") return true;
  if (action === "record.cost_update" && (field === "from" || field === "to")) return true;
  if (field === "delta") return true;
  if (field === "value") {
    if (action.startsWith("extra.")) {
      return detail.kind !== "percent";
    }
    return action.startsWith("money_entry.");
  }
  return false;
}

function modeOf(action: string, field: string, detail: Record<string, unknown>): ValueMode {
  if (field === "payment") return "payment";
  if (field === "items") return "items";
  if (field === "components") return "components";
  if (field === "extras" || field === "categories" || field === "groups" || field === "added" || field === "removed" || field === "order") {
    return "list";
  }
  if (isDateKey(action, field)) return "date";
  if (field === "bytes" || field === "savedBytes") return "bytes";
  if (field === "value" && action.startsWith("extra.") && detail.kind === "percent") {
    return "percent";
  }
  if (isMoneyKey(action, field, detail)) {
    return "money";
  }
  if (field === "method") return "method";
  if (field === "mode") return "mode";
  if (field === "role") return "role";
  if (field === "kind") {
    if (action.startsWith("product.")) return "productKind";
    if (action.startsWith("data.")) return "dataKind";
    if (action.startsWith("extra.")) return "extraKind";
    if (action.startsWith("method.")) return "method";
  }
  return "text";
}

function formatValue(value: unknown, mode: ValueMode): string {
  if (value === null || value === undefined) return "—";
  switch (mode) {
    case "money": {
      const n = num(value);
      return n === undefined ? formatAny(value) : formatRupiah(n);
    }
    case "percent": {
      const n = num(value);
      return n === undefined ? formatAny(value) : `${NUMBER_ID.format(n)}%`;
    }
    case "date": {
      const n = num(value);
      return n === undefined ? formatAny(value) : formatActivityDateTime(n);
    }
    case "bytes": {
      const n = num(value);
      return n === undefined ? formatAny(value) : formatActivityBytes(n);
    }
    case "method":
      return typeof value === "string" ? activityMethodLabel(value) : formatAny(value);
    case "mode":
      return typeof value === "string" ? activityModeLabel(value) : formatAny(value);
    case "role":
      return typeof value === "string" ? activityRoleLabel(value) : formatAny(value);
    case "productKind":
      return typeof value === "string" ? getProductKind(value) : formatAny(value);
    case "dataKind":
      return value === "product" ? "Produk" : value === "record" ? "Riwayat" : formatAny(value);
    case "extraKind":
      return value === "number"
        ? "Nominal"
        : value === "percent"
          ? "Persen"
          : formatAny(value);
    case "payment":
      return formatPayment(value);
    case "items":
      return formatItems(value);
    case "components":
      return formatItems(value);
    case "list":
      return formatAny(value);
    case "text":
      return formatAny(value);
  }
}

function formatField(
  action: string,
  field: string,
  value: unknown,
  detail: Record<string, unknown>,
): string {
  if (field === "delta") {
    const n = num(value);
    if (n !== undefined) return formatDeltaRupiah(n);
  }
  return formatValue(value, modeOf(action, field, detail));
}

/** Fields whose `from`/`to` live at the top level of `detail` rather than under `changes`. */
const TOP_LEVEL_DIFF: Record<string, { field: string; label: string }> = {
  "product.categories_update": { field: "categories", label: "Kategori" },
  "record.mode_change": { field: "mode", label: "Mode" },
  "record.cost_update": { field: "cost", label: "Modal" },
};

/**
 * The before/after rows for an activity row, or `[]` when the payload has no
 * diff (creates, deletes, malformed/old detail). Never throws.
 */
export function activityDiff(detail: unknown, action?: string): ActivityDiffRow[] {
  const rec = asRecord(detail);
  const changes = rec.changes;
  if (typeof changes === "object" && changes !== null && !Array.isArray(changes)) {
    const rows: ActivityDiffRow[] = [];
    for (const [field, value] of Object.entries(asRecord(changes))) {
      const entry = asRecord(value);
      if (has(entry, "from") || has(entry, "to")) {
        rows.push({
          field,
          label: activityFieldLabel(field),
          from: formatField(action ?? "", field, entry.from, rec),
          to: formatField(action ?? "", field, entry.to, rec),
        });
      } else {
        rows.push({
          field,
          label: activityFieldLabel(field),
          from: "—",
          to: formatField(action ?? "", field, value, rec),
        });
      }
    }
    return rows;
  }

  const top = action === undefined ? undefined : TOP_LEVEL_DIFF[action];
  if (top !== undefined && (has(rec, "from") || has(rec, "to"))) {
    const field = action === "product.categories_update" ? "categories" : action === "record.mode_change" ? "mode" : "from";
    const mode = action === "product.categories_update" ? "list" : action === "record.mode_change" ? "mode" : "money";
    return [
      {
        field,
        label: top.label,
        from: formatValue(rec.from, mode),
        to: formatValue(rec.to, mode),
      },
    ];
  }

  return [];
}

/** A readable key/value summary of the non-diff fields for a row's expanded panel. */
export function activityDetails(detail: unknown, action?: string): ActivityDetailRow[] {
  const rec = asRecord(detail);
  if (Object.keys(rec).length === 0) return [];
  const rows: ActivityDetailRow[] = [];
  const skipTopDiff = action !== undefined && TOP_LEVEL_DIFF[action] !== undefined;
  for (const [field, value] of Object.entries(rec)) {
    if (field === "changes") continue;
    if (field === "reason" || field === "reasonText") continue;
    if (skipTopDiff && (field === "from" || field === "to")) continue;
    if (value === null || value === undefined) continue;
    rows.push({
      label: activityFieldLabel(field),
      value: formatField(action ?? "", field, value, rec),
    });
  }
  return rows;
}

/** The failure reason a payload carries, if any (`auth.login_failed`, failed ops). */
export function activityReason(detail: unknown): string | null {
  const rec = asRecord(detail);
  const reason = str(rec.reason) ?? str(rec.reasonText) ?? str(rec.message);
  return reason ?? null;
}

/** The Indonesian noun a sync change names for each wire entity. */
const SYNC_ENTITY_NOUN: Record<string, string> = {
  pocket: "kantong uang",
  money: "catatan uang",
  customer: "pelanggan",
  supplier: "supplier",
  method: "metode pembayaran",
  social: "kontak sosial",
  extra: "biaya tambahan",
  product: "produk",
  combo: "paket",
  category: "kategori",
  product_category: "kategori produk",
  product_name: "nama produk",
  property: "properti",
  listing: "satuan",
  image: "gambar",
  product_event: "pergerakan stok",
  record: "transaksi",
  report_category: "kategori laporan",
  report_period: "periode laporan",
  report_line: "baris laporan",
};

function syncEntityNoun(entity: string | null): string {
  return entity === null ? "data" : (SYNC_ENTITY_NOUN[entity] ?? entity);
}

function sentenceFor(row: ActivityRow, actor: string): string {
  const rec = asRecord(row.detail);
  const detail = rec;
  const entityLabel = row.entityLabel?.trim() || undefined;
  const name =
    entityLabel ??
    str(detail.name) ??
    str(detail.key) ??
    str(detail.value) ??
    "tanpa nama";
  const money = (key: string) => {
    const n = num(detail[key]);
    return n === undefined ? "—" : formatRupiah(n);
  };
  const count = (key: string) => {
    const n = num(detail[key]);
    return n === undefined ? "—" : NUMBER_ID.format(n);
  };
  const text = (key: string) => str(detail[key]);
  const role = text("role");
  const policy = text("policy");
  const method = text("method");
  const listText = (key: string) => {
    const value = detail[key];
    if (!Array.isArray(value) || value.length === 0) return "";
    return value.map((entry) => formatAny(entry)).join(", ");
  };
  const changes = activityDiff(row.detail, row.action);
  const firstChange = changes[0];
  const changedTo = (field: string) =>
    firstChange !== undefined && firstChange.field === field ? firstChange.to : undefined;

  switch (row.action) {
    case "auth.login":
      return `${actor} masuk${role ? ` sebagai ${activityRoleLabel(role)}` : ""}`;
    case "auth.login_failed": {
      const reason = activityReason(row.detail);
      return `${actor} gagal masuk${reason ? ` (${reason})` : ""}`;
    }
    case "auth.logout":
      return `${actor} keluar${role ? ` (${activityRoleLabel(role)})` : ""}`;

    case "record.sale": {
      const parts: string[] = [];
      if (detail.lines !== undefined) parts.push(`${count("lines")} barang`);
      if (method !== undefined) parts.push(activityMethodLabel(method));
      const rounding = num(detail.rounding);
      if (rounding !== undefined && rounding !== 0) parts.push(`pembulatan ${formatRupiah(rounding)}`);
      return `${actor} mencatat penjualan ${money("total")}${parts.length > 0 ? ` (${parts.join(", ")})` : ""}`;
    }
    case "record.purchase":
      return `${actor} mencatat pembelian ${money("total")}${detail.lines !== undefined ? ` (${count("lines")} barang)` : ""}`;
    case "record.adjustment": {
      const extras = formatItems(detail.extras);
      return `${actor} mencatat penyesuaian ${money("total")}${extras !== "—" ? ` (${extras})` : ""}`;
    }
    case "record.note_update":
      return `${actor} mengubah catatan transaksi ${name}`;
    case "record.date_update":
      return `${actor} mengubah tanggal transaksi ${name}`;
    case "record.payment_update":
      return `${actor} mengubah pembayaran transaksi ${name}`;
    case "record.credit_open":
      return `${actor} membuka transaksi kredit ${money("total")}`;
    case "record.credit_settle": {
      const parts = [formatRupiah(num(detail.pay) ?? 0)];
      if (method !== undefined) parts.push(activityMethodLabel(method));
      const rounding = num(detail.rounding);
      if (rounding !== undefined && rounding !== 0) parts.push(`pembulatan ${formatRupiah(rounding)}`);
      return `${actor} melunasi transaksi kredit ${parts.join(" · ")}`;
    }
    case "record.cost_update": {
      const listing = text("listing") ?? entityLabel ?? "produk";
      const from = formatRupiah(num(detail.from) ?? 0);
      const to = formatRupiah(num(detail.to) ?? 0);
      return `${actor} mengubah modal ${listing} dari ${from} menjadi ${to}`;
    }
    case "record.mode_change":
      return `${actor} mengubah mode transaksi dari ${text("from") === undefined ? "—" : activityModeLabel(text("from") ?? "")} ke ${text("to") === undefined ? "—" : activityModeLabel(text("to") ?? "")}`;
    case "record.delete": {
      const parts: string[] = [];
      if (detail.lines !== undefined) parts.push(`${count("lines")} barang`);
      if (text("mode") !== undefined) parts.push(activityModeLabel(text("mode") ?? ""));
      return `${actor} menghapus transaksi ${money("total")}${parts.length > 0 ? ` (${parts.join(", ")})` : ""}`;
    }
    case "record.reprint":
      return `${actor} mencetak ulang struk ${money("total")}`;

    case "product.create":
      return `${actor} menambahkan produk ${name}`;
    case "product.update":
      return `${actor} mengubah produk ${name}`;
    case "product.publish":
      return detail.published === false
        ? `${actor} menyembunyikan produk ${name}`
        : `${actor} menerbitkan produk ${name}`;
    case "product.categories_update":
      return `${actor} mengubah kategori produk ${name}`;
    case "product.listing_add": {
      const listing = text("name") ?? "satuan";
      const price = num(detail.price);
      return `${actor} menambahkan satuan ${listing}${price === undefined ? "" : ` ${formatRupiah(price)}`} pada produk ${name}`;
    }
    case "product.listing_update": {
      const listing = text("name") ?? "satuan";
      return `${actor} mengubah satuan ${listing} pada produk ${name}`;
    }
    case "product.listing_remove":
      return `${actor} menghapus satuan ${text("name") ?? "satuan"} dari produk ${name}`;
    case "product.property_add":
      return `${actor} menambahkan properti ${text("key") ?? "—"} pada produk ${name}`;
    case "product.property_update":
      return `${actor} mengubah properti ${changedTo("key") ?? text("key") ?? "—"} pada produk ${name}`;
    case "product.property_remove":
      return `${actor} menghapus properti ${text("key") ?? "—"} dari produk ${name}`;
    case "product.alias_add":
      return `${actor} menambahkan alias ${text("value") ?? "—"} pada produk ${name}`;
    case "product.alias_update":
      return `${actor} mengubah alias pada produk ${name}`;
    case "product.alias_remove":
      return `${actor} menghapus alias ${text("value") ?? "—"} dari produk ${name}`;
    case "product.image_update": {
      const added = list(detail.added).length;
      const removed = list(detail.removed).length;
      const parts: string[] = [];
      if (added > 0) parts.push(`+${added}`);
      if (removed > 0) parts.push(`-${removed}`);
      const total = num(detail.count);
      if (parts.length === 0 && total !== undefined) parts.push(`${NUMBER_ID.format(total)} gambar`);
      return `${actor} memperbarui gambar produk ${name}${parts.length > 0 ? ` (${parts.join(" ")})` : ""}`;
    }
    case "product.stock_receive": {
      const value = count("value");
      const capital = num(detail.capital);
      return `${actor} menambah stok ${name} sebanyak ${value}${capital === undefined ? "" : ` (modal ${formatRupiah(capital)})`}`;
    }
    case "product.stock_adjust":
      return `${actor} menyesuaikan stok ${name}`;
    case "product.stock_consume":
      return `${actor} mengurangi stok ${name} sebanyak ${count("value")}`;
    case "product.stock_remove":
      return `${actor} menghapus stok ${name} sebanyak ${count("value")}`;
    case "product.stock_recalc":
      return `${actor} menghitung ulang stok (${count("changed")} dari ${count("total")} berubah)`;
    case "product.delete":
      return `${actor} menghapus produk ${text("name") ?? name}`;

    case "category.create":
      return `${actor} menambahkan kategori ${text("name") ?? name}`;
    case "category.update":
      return `${actor} mengubah kategori ${name}`;
    case "category.delete":
      return `${actor} menghapus kategori ${text("name") ?? name}`;
    case "combo.create": {
      const price = num(detail.price);
      const components = formatItems(detail.components);
      const parts: string[] = [];
      if (price !== undefined) parts.push(formatRupiah(price));
      if (components !== "—") parts.push(components);
      return `${actor} menambahkan paket ${text("name") ?? name}${parts.length > 0 ? ` (${parts.join(" · ")})` : ""}`;
    }
    case "combo.update":
      return `${actor} mengubah paket ${name}`;
    case "combo.delete":
      return `${actor} menghapus paket ${text("name") ?? name}`;

    case "cashier.create":
      return `${actor} menambahkan kasir ${text("name") ?? name}${policy ?? role ? ` (${policy ?? activityRoleLabel(role ?? "")})` : ""}`;
    case "cashier.update":
      return `${actor} mengubah data kasir ${name}`;
    case "cashier.password_update":
      return detail.self === true
        ? `${actor} mengubah kata sandi sendiri`
        : `${actor} mengubah kata sandi kasir ${name}`;
    case "cashier.delete":
      return `${actor} menghapus kasir ${text("name") ?? name}${policy ?? role ? ` (${policy ?? activityRoleLabel(role ?? "")})` : ""}`;

    case "policy.create":
      return `${actor} menambahkan kebijakan ${text("name") ?? name}${detail.permissions !== undefined ? ` (${count("permissions")} izin)` : ""}`;
    case "policy.update":
      return `${actor} mengubah kebijakan ${name}`;
    case "policy.duplicate":
      return `${actor} menduplikat kebijakan ${text("name") ?? name}`;
    case "policy.delete":
      return `${actor} menghapus kebijakan ${text("name") ?? name}`;

    case "customer.create":
      return `${actor} menambahkan pelanggan ${text("name") ?? name}${text("phone") ? ` (${text("phone")})` : ""}`;
    case "customer.update":
      return `${actor} mengubah pelanggan ${name}`;
    case "customer.delete":
      return `${actor} menghapus pelanggan ${text("name") ?? name}`;

    case "supplier.create":
      return `${actor} menambahkan supplier ${text("name") ?? name}`;
    case "supplier.update":
      return `${actor} mengubah supplier ${name}`;
    case "supplier.delete":
      return `${actor} menghapus supplier ${text("name") ?? name}`;

    case "method.create":
      return `${actor} menambahkan metode pembayaran ${text("internalName") ?? name}${text("kind") ? ` (${activityMethodLabel(text("kind") ?? "")})` : ""}`;
    case "method.update":
      return `${actor} mengubah metode pembayaran ${name}`;
    case "method.default_update": {
      const kindLabel = activityMethodLabel(text("kind") ?? "");
      const from = text("from") ?? "kosong";
      const to = text("to") ?? "kosong";
      return `${actor} mengubah metode default ${kindLabel} dari ${from} menjadi ${to}`;
    }
    case "method.delete":
      return `${actor} menghapus metode pembayaran ${text("internalName") ?? name}`;

    case "extra.create": {
      const value = formatField(row.action, "value", detail.value, detail);
      return `${actor} menambahkan biaya tambahan ${text("name") ?? name}${detail.value === undefined ? "" : ` (${value})`}`;
    }
    case "extra.update":
      return `${actor} mengubah biaya tambahan ${name}`;
    case "extra.delete":
      return `${actor} menghapus biaya tambahan ${text("name") ?? name}`;

    case "social.create":
      return `${actor} menambahkan kontak sosial ${text("name") ?? name}${text("value") ? ` (${text("value")})` : ""}`;
    case "social.update":
      return `${actor} mengubah kontak sosial ${name}`;
    case "social.delete":
      return `${actor} menghapus kontak sosial ${text("name") ?? name}`;

    case "money_pocket.create":
      return `${actor} menambahkan kantong uang ${text("name") ?? name}${text("type") ? ` (${text("type")})` : ""}`;
    case "money_pocket.update":
      return `${actor} mengubah kantong uang ${name}`;
    case "money_pocket.delete":
      return `${actor} menghapus kantong uang ${text("name") ?? name}`;
    case "money_entry.create": {
      const pocket = text("pocket");
      const note = text("note");
      const delta = num(detail.delta);
      return `${actor} mencatat uang ${money("value")}${delta === undefined ? "" : ` (selisih ${formatDeltaRupiah(delta)})`}${pocket ? ` di ${pocket}` : ""}${note ? ` (${note})` : ""}`;
    }
    case "money_entry.update": {
      const pocket = text("pocket");
      return `${actor} mengubah catatan uang${pocket ? ` di ${pocket}` : ""}${entityLabel ? ` (${entityLabel})` : ""}`;
    }
    case "money_entry.delete": {
      const pocket = text("pocket");
      return `${actor} menghapus catatan uang ${money("value")}${pocket ? ` di ${pocket}` : ""}`;
    }

    case "setting.shop_update":
      return `${actor} mengubah pengaturan toko`;
    case "setting.printer_update":
      return `${actor} mengubah pengaturan printer`;

    case "data.backup": {
      const bytes = num(detail.bytes);
      return `${actor} mencadangkan data${bytes === undefined ? "" : ` (${formatActivityBytes(bytes)})`}`;
    }
    case "data.export":
      return `${actor} mengekspor data ${formatField(row.action, "kind", detail.kind, detail)}${detail.count !== undefined ? ` (${count("count")} baris)` : ""}`;
    case "data.import":
      return `${actor} mengimpor data ${formatField(row.action, "kind", detail.kind, detail)} (${count("imported")} masuk, ${count("skipped")} dilewati, ${count("failed")} gagal)`;
    case "data.image_shrink":
      return `${actor} memperkecil ${count("count")} gambar${detail.savedBytes !== undefined ? ` (hemat ${formatActivityBytes(num(detail.savedBytes) ?? 0)})` : ""}`;

    case "sync.entity_change": {
      const entity = syncEntityNoun(row.entity);
      const label = entityLabel ?? row.entityId ?? name;
      const operation = text("operation");
      if (operation === "insert") return `${actor} menerima ${entity} baru ${label} dari server`;
      if (operation === "delete") {
        return `${actor} menerima penghapusan ${entity} ${label} dari server`;
      }
      return `${actor} menerima perubahan ${entity} ${label} dari server`;
    }
    case "sync.blob_change": {
      const kind = text("kind") === "combo_cover" ? "sampul combo" : "gambar";
      const label = entityLabel ?? row.entityId ?? name;
      const verb = text("outcome") === "adopted" ? "mengadopsi" : "mengunduh";
      return `${actor} ${verb} ${kind} ${label} dari server`;
    }
    case "sync.connect":
      return `${actor} menghubungkan sinkronisasi ke ${text("baseUrl") ?? "server"}`;
    case "sync.disconnect":
      return `${actor} memutus sinkronisasi`;
    case "sync.run": {
      const parts: string[] = [];
      if (detail.pulled !== undefined) parts.push(`${count("pulled")} diunduh`);
      if (detail.pushed !== undefined) parts.push(`${count("pushed")} diunggah`);
      if (detail.rejected !== undefined) parts.push(`${count("rejected")} ditolak`);
      return `${actor} menjalankan sinkronisasi${parts.length > 0 ? ` (${parts.join(", ")})` : ""}`;
    }
    case "sync.reset": {
      const groups = listText("groups");
      return `${actor} mengatur ulang sinkronisasi${groups !== "" ? ` (${groups})` : ""}`;
    }

    case "activity.archive": {
      const from = num(detail.from);
      const to = num(detail.to);
      const range =
        from !== undefined && to !== undefined
          ? ` (${formatActivityDateTime(from)} – ${formatActivityDateTime(to)})`
          : "";
      return `${actor} mengarsipkan ${count("count")} aktivitas${range}`;
    }

    default:
      return `${actor} melakukan ${row.action}`;
  }
}

/**
 * Renders any activity row into a sentence, diff, summary and failure reason.
 * Unknown action keys (e.g. an archive written by a newer build) fall back to
 * `<actor> melakukan <action>` instead of hiding or crashing.
 */
export function renderActivity(row: ActivityRow): RenderedActivity {
  const actor = activityActor(row);
  return {
    actor,
    title: sentenceFor(row, actor),
    diff: activityDiff(row.detail, row.action),
    details: activityDetails(row.detail, row.action),
    reason: activityReason(row.detail),
  };
}

/** The action part of the rendered sentence, without the leading actor name. */
export function activityPhrase(rendered: Pick<RenderedActivity, "actor" | "title">): string {
  const prefix = `${rendered.actor} `;
  return rendered.title.startsWith(prefix) ? rendered.title.slice(prefix.length) : rendered.title;
}
