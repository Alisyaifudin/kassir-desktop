/**
 * The Activity vocabulary: every action key the app can write, the group it
 * belongs to (for the filter dropdown), and the `detail` payload it carries.
 *
 * Keys are stable forever: an archive written by one version is read by later
 * ones, so a key is never renamed or reused with a different meaning. `detail`
 * shapes are documented here as the contract between the instrumented service
 * (writer) and the activity renderer (reader). Readers must stay defensive:
 * an archive from the future may carry a key this build does not know.
 *
 * Rules:
 *   - never put parameters in the key (`record.note_update`, not
 *     `record.note_update_to_bonus`);
 *   - one service write → one key → one sentence;
 *   - `detail` is a before/after diff for edits, a payload for creates/deletes;
 *   - never passwords, hashes, tokens or image bytes.
 */

export const ACTIVITY_GROUPS = [
  { id: "auth", label: "Masuk & Keluar" },
  { id: "record", label: "Transaksi" },
  { id: "product", label: "Produk" },
  { id: "catalog", label: "Kategori & Paket" },
  { id: "cashier", label: "Kasir" },
  { id: "policy", label: "Kebijakan" },
  { id: "customer", label: "Pelanggan" },
  { id: "supplier", label: "Supplier" },
  { id: "method", label: "Metode Pembayaran" },
  { id: "extra", label: "Biaya Tambahan" },
  { id: "social", label: "Kontak Sosial" },
  { id: "money", label: "Uang" },
  { id: "setting", label: "Pengaturan" },
  { id: "data", label: "Data" },
  { id: "sync", label: "Sinkronisasi" },
  { id: "archive", label: "Arsip" },
] as const;

export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number]["id"];

/**
 * Every action, with the detail shape it writes.
 *
 * `detail` examples are contracts:
 *   `{ from, to }` is a single changed field inside `changes`,
 *   `{ changes: { field: { from, to } } }` is an edit diff.
 */
export const ACTIVITY_ACTION_DEFS = [
  // ── Masuk & Keluar ────────────────────────────────────────────────────────
  { key: "auth.login", group: "auth", detail: "{ role }" },
  {
    key: "auth.login_failed",
    group: "auth",
    detail: "{ reason } — actor is null, actor_name = attempted account name",
  },
  { key: "auth.logout", group: "auth", detail: "{ role }" },

  // ── Transaksi ─────────────────────────────────────────────────────────────
  {
    key: "record.sale",
    group: "record",
    detail: "{ total, rounding, method, lines, items: [{ name, qty, price }] }",
  },
  {
    key: "record.purchase",
    group: "record",
    detail: "{ total, lines, items: [{ name, qty, price }] }",
  },
  {
    key: "record.adjustment",
    group: "record",
    detail: "{ total, extras: [{ name, value }] }",
  },
  { key: "record.note_update", group: "record", detail: "{ changes: { note: { from, to } } }" },
  {
    key: "record.date_update",
    group: "record",
    detail: "{ changes: { paidAt?: { from, to }, creditAt?: { from, to } } }",
  },
  {
    key: "record.payment_update",
    group: "record",
    detail: "{ changes: { payment: { from: [{ method, pay }], to: [{ method, pay }] } } }",
  },
  { key: "record.credit_open", group: "record", detail: "{ total }" },
  {
    key: "record.credit_settle",
    group: "record",
    detail: "{ pay, rounding, method? }",
  },
  {
    key: "record.cost_update",
    group: "record",
    detail: "{ listing, lineId, from, to, reason }",
  },
  {
    key: "record.mode_change",
    group: "record",
    detail: "{ from, to, fromId, newId }",
  },
  {
    key: "record.delete",
    group: "record",
    detail: "{ total, mode, lines }",
  },
  { key: "record.reprint", group: "record", detail: "{ total, printedAt }" },

  // ── Produk ────────────────────────────────────────────────────────────────
  {
    key: "product.create",
    group: "product",
    detail: "{ name, note, listings: [{ name, price, unit }], stock: { value, capital }, categories: [string] }",
  },
  {
    key: "product.update",
    group: "product",
    detail: "{ changes: { name?: { from, to }, note?: { from, to } } }",
  },
  { key: "product.publish", group: "product", detail: "{ published }" },
  {
    key: "product.categories_update",
    group: "product",
    detail: "{ from: [string], to: [string] } — category names",
  },
  {
    key: "product.listing_add",
    group: "product",
    detail: "{ listingId, name, price, unit, kind, code }",
  },
  {
    key: "product.listing_update",
    group: "product",
    detail: "{ listingId, name, changes: { name?, price?, unit?, kind?, code? } }",
  },
  {
    key: "product.listing_remove",
    group: "product",
    detail: "{ listingId, name, price }",
  },
  {
    key: "product.property_add",
    group: "product",
    detail: "{ propertyId, key, value }",
  },
  {
    key: "product.property_update",
    group: "product",
    detail: "{ propertyId, changes: { key?, value? } }",
  },
  {
    key: "product.property_remove",
    group: "product",
    detail: "{ propertyId, key, value }",
  },
  {
    key: "product.alias_add",
    group: "product",
    detail: "{ productNameId, value }",
  },
  {
    key: "product.alias_update",
    group: "product",
    detail: "{ productNameId, changes: { value: { from, to } } }",
  },
  {
    key: "product.alias_remove",
    group: "product",
    detail: "{ productNameId, value }",
  },
  {
    key: "product.image_update",
    group: "product",
    detail: "{ added: [name], removed: [name], order: [id]?, count }",
  },
  {
    key: "product.stock_receive",
    group: "product",
    detail: "{ stockId, value, capital }",
  },
  {
    key: "product.stock_adjust",
    group: "product",
    detail: "{ stockId, changes: { value?, capital?, note? } }",
  },
  {
    key: "product.stock_consume",
    group: "product",
    detail: "{ stockId, value, note }",
  },
  {
    key: "product.stock_remove",
    group: "product",
    detail: "{ stockId, value, capital }",
  },
  {
    key: "product.stock_recalc",
    group: "product",
    detail: "{ changed, total }",
  },
  {
    key: "product.delete",
    group: "product",
    detail: "{ name, listings, lots }",
  },

  // ── Kategori & Paket ──────────────────────────────────────────────────────
  { key: "category.create", group: "catalog", detail: "{ name }" },
  { key: "category.update", group: "catalog", detail: "{ changes: { name: { from, to } } }" },
  { key: "category.delete", group: "catalog", detail: "{ name }" },
  {
    key: "combo.create",
    group: "catalog",
    detail: "{ name, active, components: [{ name, quantity }], extras: [string], price }",
  },
  {
    key: "combo.update",
    group: "catalog",
    detail: "{ name, changes: { name?, active?, components?, extras? } }",
  },
  { key: "combo.delete", group: "catalog", detail: "{ name }" },

  // ── Kasir ─────────────────────────────────────────────────────────────────
  { key: "cashier.create", group: "cashier", detail: "{ name, policy }" },
  {
    key: "cashier.update",
    group: "cashier",
    detail: "{ changes: { name?: { from, to }, policy?: { from, to } }, permissions?: { from, to } }",
  },
  { key: "cashier.password_update", group: "cashier", detail: "{ self }" },
  { key: "cashier.delete", group: "cashier", detail: "{ name, policy }" },

  // ── Kebijakan ─────────────────────────────────────────────────────────────
  { key: "policy.create", group: "policy", detail: "{ name, permissions }" },
  { key: "policy.update", group: "policy", detail: "{ name, permissions }" },
  { key: "policy.duplicate", group: "policy", detail: "{ from, name, permissions }" },
  { key: "policy.delete", group: "policy", detail: "{ name }" },

  // ── Pelanggan ─────────────────────────────────────────────────────────────
  { key: "customer.create", group: "customer", detail: "{ name, phone }" },
  {
    key: "customer.update",
    group: "customer",
    detail: "{ changes: { name?: { from, to }, phone?: { from, to } } }",
  },
  { key: "customer.delete", group: "customer", detail: "{ name, phone }" },

  // ── Supplier ──────────────────────────────────────────────────────────────
  { key: "supplier.create", group: "supplier", detail: "{ name, note }" },
  {
    key: "supplier.update",
    group: "supplier",
    detail: "{ changes: { name?: { from, to }, note?: { from, to } } }",
  },
  { key: "supplier.delete", group: "supplier", detail: "{ name, note }" },

  // ── Metode Pembayaran ─────────────────────────────────────────────────────
  { key: "method.create", group: "method", detail: "{ internalName, publicName, kind }" },
  {
    key: "method.update",
    group: "method",
    detail: "{ changes: { internalName?: { from, to }, publicName?: { from, to } } }",
  },
  {
    key: "method.default_update",
    group: "method",
    detail: "{ kind, from, to } — method display names, null when unset",
  },
  { key: "method.delete", group: "method", detail: "{ internalName, publicName, kind }" },

  // ── Biaya Tambahan ────────────────────────────────────────────────────────
  { key: "extra.create", group: "extra", detail: "{ name, value, kind }" },
  {
    key: "extra.update",
    group: "extra",
    detail: "{ changes: { name?, value?, kind? } }",
  },
  { key: "extra.delete", group: "extra", detail: "{ name, value, kind }" },

  // ── Kontak Sosial ─────────────────────────────────────────────────────────
  { key: "social.create", group: "social", detail: "{ name, value }" },
  {
    key: "social.update",
    group: "social",
    detail: "{ changes: { name?: { from, to }, value?: { from, to } } }",
  },
  { key: "social.delete", group: "social", detail: "{ name, value }" },

  // ── Uang ──────────────────────────────────────────────────────────────────
  { key: "money_pocket.create", group: "money", detail: "{ name, type }" },
  {
    key: "money_pocket.update",
    group: "money",
    detail: "{ changes: { name?: { from, to }, type?: { from, to }, ordering?: { from, to } } }",
  },
  { key: "money_pocket.delete", group: "money", detail: "{ name, type }" },
  {
    key: "money_entry.create",
    group: "money",
    detail: "{ pocket, value, delta?, note, timestamp } — delta only for a change pocket",
  },
  {
    key: "money_entry.update",
    group: "money",
    detail: "{ pocket, changes: { value?, note?, timestamp? } }",
  },
  {
    key: "money_entry.delete",
    group: "money",
    detail: "{ pocket, value, note, timestamp }",
  },

  // ── Pengaturan ────────────────────────────────────────────────────────────
  {
    key: "setting.shop_update",
    group: "setting",
    detail: "{ changes: { name?, owner?, address?, footer?, header?, showCashier? } }",
  },
  {
    key: "setting.printer_update",
    group: "setting",
    detail: "{ changes: { name?: { from, to }, width?: { from, to } } }",
  },

  // ── Data ──────────────────────────────────────────────────────────────────
  { key: "data.backup", group: "data", detail: "{ bytes }" },
  {
    key: "data.export",
    group: "data",
    detail: "{ kind: 'product' | 'record', count, from?, to? }",
  },
  {
    key: "data.import",
    group: "data",
    detail: "{ kind: 'product' | 'record', imported, skipped, failed, file?, from?, to? }",
  },
  { key: "data.image_shrink", group: "data", detail: "{ count, savedBytes }" },

  // ── Sinkronisasi ──────────────────────────────────────────────────────────
  { key: "sync.connect", group: "sync", detail: "{ baseUrl, message? } — never the token" },
  { key: "sync.disconnect", group: "sync", detail: "{}" },
  {
    key: "sync.entity_change",
    group: "sync",
    detail:
      "{ group, operation: 'insert' | 'update' | 'delete', seq?, changes?, children? } — a server row/aggregate applied locally",
  },
  {
    key: "sync.blob_change",
    group: "sync",
    detail:
      "{ kind: 'image' | 'combo_cover', version, sha256, bytes?, outcome: 'downloaded' | 'adopted' }",
  },
  {
    key: "sync.run",
    group: "sync",
    detail: "{ pulled, pushed, rejected, durationMs, source } — manual runs only",
  },
  { key: "sync.reset", group: "sync", detail: "{ groups }" },

  // ── Arsip ─────────────────────────────────────────────────────────────────
  {
    key: "activity.archive",
    group: "archive",
    detail: "{ from, to, count, path, bytes, sha256 }",
  },
] as const satisfies readonly { key: string; group: ActivityGroup; detail: string }[];

export type ActivityAction = (typeof ACTIVITY_ACTION_DEFS)[number]["key"];

export const ACTIVITY_ACTIONS: readonly ActivityAction[] = ACTIVITY_ACTION_DEFS.map(
  (def) => def.key,
);

export const ACTION_GROUP: Record<ActivityAction, ActivityGroup> = Object.fromEntries(
  ACTIVITY_ACTION_DEFS.map((def) => [def.key, def.group]),
) as Record<ActivityAction, ActivityGroup>;

/** Every action in `groups`, in registry order. Unknown group ids are ignored. */
export function actionsInGroups(groups: readonly ActivityGroup[]): ActivityAction[] {
  const wanted = new Set(groups);
  return ACTIVITY_ACTION_DEFS.filter((def) => wanted.has(def.group)).map(
    (def) => def.key,
  );
}

/** The detail-shape documentation for one action, or null for an unknown key. */
export function actionDetailDoc(action: string): string | null {
  return ACTIVITY_ACTION_DEFS.find((def) => def.key === action)?.detail ?? null;
}
