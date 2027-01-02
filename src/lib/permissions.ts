/**
 * The permission catalog — the single source of truth for what a policy can
 * grant.
 *
 * Codes are stable API strings (`product.edit`), never labels. A policy stores
 * codes; the console renders `label`/`description` from this catalog, so renaming
 * a checkbox cannot silently change what a stored policy means.
 *
 * Two rules make policies safe to edit:
 *
 *   * **Dependencies are added, never trusted to the caller.** Granting
 *     `product.price.edit` also grants what it cannot work without.
 *   * **Super-admin-only codes are not grantable.** They are filtered out of any
 *     incoming policy and reported as a validation error; the built-in Admin
 *     policy has every code, including those.
 *
 * Unknown codes are dropped when a stored policy is read (an upgrade may remove
 * a permission); they are rejected when a policy is written (a typo must not
 * look like a deliberate grant).
 */

export const ADMIN_POLICY_ID = "pol_admin";
export const USER_POLICY_ID = "pol_user";
/** Sentinel account policy id when permissions were edited manually. */
export const CUSTOM_POLICY_ID = "custom";
export const CUSTOM_POLICY_NAME = "Custom";

/** Starter permissions seeded onto the built-in User policy (migration 72). */
export const USER_POLICY_DEFAULT_PERMISSIONS = [
  "pos.sell",
  "product.view",
  "record.line.basic.view",
  "record.view",
  "transaction.manage",
] as const;

export const PERMISSION_GROUPS = [
  {
    id: "pos",
    label: "Toko & stok",
    description: "Penjualan, pembelian, dan transaksi manual.",
  },
  {
    id: "products",
    label: "Produk",
    description: "Katalog, harga, stok, kategori, dan gambar produk.",
  },
  {
    id: "records",
    label: "Transaksi",
    description: "Riwayat penjualan/pembelian dan koreksinya.",
  },
  {
    id: "money",
    label: "Uang & laporan",
    description: "Kas, kantong, laporan, dan analisis.",
  },
  {
    id: "directories",
    label: "Direktori",
    description: "Pelanggan, metode pembayaran, kontak, dan biaya tambahan.",
  },
  {
    id: "system",
    label: "Toko & sistem",
    description: "Profil toko, data, perangkat, log aktivitas, dan akses.",
  },
] as const;

export type PermissionGroup = (typeof PERMISSION_GROUPS)[number]["id"];

export interface PermissionDef {
  code: string;
  group: PermissionGroup;
  label: string;
  description: string;
  /** Codes this one cannot work without. Added automatically. */
  dependsOn: readonly string[];
  /** Not selectable in a policy; the built-in Admin policy has it. */
  superAdminOnly?: boolean;
}

const defs = [
  // -------------------------------------------------------------------------
  // POS & purchases
  // -------------------------------------------------------------------------
  {
    code: "pos.sell",
    group: "pos",
    label: "Jual di Toko",
    description: "Membuka layar kasir untuk membuat penjualan dan menerima pembayaran.",
    dependsOn: [],
  },
  {
    code: "restock.manage",
    group: "pos",
    label: "Catat pembelian",
    description: "Membuka layar Stok untuk mencatat pembelian barang.",
    dependsOn: [],
  },
  {
    code: "transaction.manage",
    group: "pos",
    label: "Transaksi manual",
    description: "Mencatat penyesuaian transaksi tanpa stok.",
    dependsOn: [],
  },

  // -------------------------------------------------------------------------
  // Products
  // -------------------------------------------------------------------------
  {
    code: "product.view",
    group: "products",
    label: "Lihat produk",
    description: "Daftar dan detail produk: nama, listing, gambar, properti.",
    dependsOn: [],
  },
  {
    code: "product.cost.view",
    group: "products",
    label: "Lihat modal & margin",
    description: "Modal per pcs dan margin. Sensitif.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.create",
    group: "products",
    label: "Tambah produk",
    description: "Membuat produk baru.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.edit",
    group: "products",
    label: "Ubah produk",
    description: "Nama, catatan, listing, harga, properti, dan nama alternatif produk.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.delete",
    group: "products",
    label: "Hapus produk",
    description: "Menghapus produk beserta anak-anaknya.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.stock.adjust",
    group: "products",
    label: "Sesuaikan stok",
    description: "Menambah atau mengurangi stok secara manual, dengan catatan.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.publish",
    group: "products",
    label: "Terbitkan / tarik produk",
    description: "Mengubah status tampil produk di katalog.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.image.manage",
    group: "products",
    label: "Kelola gambar produk",
    description: "Menambah, menghapus, dan mengurutkan gambar galeri produk.",
    dependsOn: ["product.view"],
  },
  {
    code: "product.category.manage",
    group: "products",
    label: "Kelola kategori",
    description: "Buat, ubah, hapus kategori dan menautkannya ke produk.",
    dependsOn: ["product.view"],
  },
  {
    code: "combo.manage",
    group: "products",
    label: "Kelola kombo",
    description: "Membuat, mengubah, dan menghapus paket kombo.",
    dependsOn: ["product.view"],
  },

  // -------------------------------------------------------------------------
  // Records
  // -------------------------------------------------------------------------
  {
    code: "record.view",
    group: "records",
    label: "Lihat transaksi",
    description: "Membuka daftar dan ringkasan transaksi: total, pembayaran, dan pihak. Akses baris barang/biaya diatur izin baris.",
    dependsOn: [],
  },
  {
    code: "record.line.basic.view",
    group: "records",
    label: "Lihat baris (kategori bawaan)",
    description: "Melihat baris barang dan biaya yang diklasifikasikan ke kategori bawaan laporan.",
    dependsOn: ["record.view"],
  },
  {
    code: "record.line.full.view",
    group: "records",
    label: "Lihat baris (semua kategori)",
    description: "Melihat semua baris barang dan biaya, termasuk kategori buatan sendiri dan yang belum diklasifikasi.",
    dependsOn: ["record.view", "record.line.basic.view"],
  },
  {
    code: "classification.view",
    group: "records",
    label: "Lihat klasifikasi",
    description: "Membuka mode Klasifikasi pada halaman Riwayat. Membutuhkan akses riwayat.",
    dependsOn: ["record.view", "record.line.basic.view"],
  },
  {
    code: "record.cost.view",
    group: "records",
    label: "Lihat modal & laba transaksi",
    description: "Modal per baris pada transaksi penjualan. Sensitif.",
    dependsOn: ["record.view"],
  },
  {
    code: "record.edit",
    group: "records",
    label: "Ubah transaksi",
    description: "Catatan, pembayaran, tanggal, mode, dan koreksi transaksi.",
    dependsOn: ["record.view"],
  },
  {
    code: "record.delete",
    group: "records",
    label: "Hapus transaksi",
    description: "Menghapus transaksi dan mengembalikan pergerakan stoknya.",
    dependsOn: ["record.view"],
  },
  {
    code: "record.settle",
    group: "records",
    label: "Lunasi kredit / utang",
    description: "Menyelesaikan transaksi kredit pelanggan.",
    dependsOn: ["record.edit"],
  },
  {
    code: "debt.view",
    group: "records",
    label: "Lihat utang pelanggan",
    description: "Daftar transaksi kredit yang belum lunas.",
    dependsOn: ["record.view"],
  },

  // -------------------------------------------------------------------------
  // Money & reports
  // -------------------------------------------------------------------------
  {
    code: "money.view",
    group: "money",
    label: "Lihat uang",
    description: "Kantong kas dan riwayat mutasi uang.",
    dependsOn: [],
  },
  {
    code: "money.manage",
    group: "money",
    label: "Kelola uang",
    description: "Tambah, ubah, hapus kantong dan catatan uang.",
    dependsOn: ["money.view"],
  },
  {
    code: "report.view",
    group: "money",
    label: "Lihat laporan",
    description: "Laporan penjualan, pembayaran, dan klasifikasi.",
    dependsOn: [],
  },
  {
    code: "analytics.view",
    group: "money",
    label: "Lihat analisis",
    description: "Grafik arus kas, laba, produk, waktu, dan jaringan produk.",
    dependsOn: ["record.view"],
  },

  // -------------------------------------------------------------------------
  // Directories
  // -------------------------------------------------------------------------
  {
    code: "customer.manage",
    group: "directories",
    label: "Kelola pelanggan",
    description: "Tambah, ubah, dan hapus direktori pelanggan.",
    dependsOn: [],
  },
  {
    code: "method.manage",
    group: "directories",
    label: "Kelola metode pembayaran",
    description: "Tambah, ubah, hapus, dan atur metode pembayaran bawaan.",
    dependsOn: [],
  },
  {
    code: "social.manage",
    group: "directories",
    label: "Kelola kontak toko",
    description: "Tambah, ubah, dan hapus kontak media sosial toko.",
    dependsOn: [],
  },
  {
    code: "extra.view",
    group: "directories",
    label: "Lihat biaya tambahan",
    description: "Daftar biaya dan potongan tambahan.",
    dependsOn: [],
  },
  {
    code: "extra.manage",
    group: "directories",
    label: "Kelola biaya tambahan",
    description: "Tambah, ubah, dan hapus biaya atau potongan tambahan.",
    dependsOn: ["extra.view"],
  },

  // -------------------------------------------------------------------------
  // Store & system
  // -------------------------------------------------------------------------
  {
    code: "shop.profile.edit",
    group: "system",
    label: "Ubah profil toko",
    description: "Menyimpan identitas toko dan opsi kasir.",
    dependsOn: [],
  },
  {
    code: "data.manage",
    group: "system",
    label: "Kelola data",
    description: "Membuat cadangan, memulihkan, dan mengunduh data aplikasi.",
    dependsOn: [],
  },
  {
    code: "image.manage",
    group: "system",
    label: "Rapikan gambar tersimpan",
    description: "Mengoptimalkan dan memeriksa gambar yang tersimpan di perangkat.",
    dependsOn: [],
  },
  {
    code: "device.manage",
    group: "system",
    label: "Kelola sinkronisasi",
    description: "Menghubungkan aplikasi ke server dan mengirim data.",
    dependsOn: [],
  },
  {
    code: "printer.manage",
    group: "system",
    label: "Kelola printer",
    description: "Memilih printer dan lebar kertas untuk struk.",
    dependsOn: [],
  },
  {
    code: "audit.view",
    group: "system",
    label: "Lihat jejak aktivitas",
    description: "Catatan siapa mengubah apa dan arsipnya. Sensitif.",
    dependsOn: [],
  },
  {
    code: "user.manage",
    group: "system",
    label: "Kelola pengguna",
    description: "Membuat, mengubah, dan menghapus akun kasir. Hanya Admin.",
    dependsOn: [],
    superAdminOnly: true,
  },
  {
    code: "policy.manage",
    group: "system",
    label: "Kelola kebijakan",
    description: "Membuat dan mengubah kebijakan izin. Hanya Admin.",
    dependsOn: [],
    superAdminOnly: true,
  },
] as const satisfies readonly PermissionDef[];

export type PermissionCode = (typeof defs)[number]["code"];

export const PERMISSIONS: PermissionDef[] = [...defs];

export const PERMISSION_BY_CODE = new Map(PERMISSIONS.map((entry) => [entry.code, entry]));
export const ALL_PERMISSION_CODES: PermissionCode[] = PERMISSIONS.map(
  (entry) => entry.code as PermissionCode,
);
export const GRANTABLE_CODES: PermissionCode[] = PERMISSIONS.filter(
  (entry) => entry.superAdminOnly !== true,
).map((entry) => entry.code as PermissionCode);

/** A Set of every code, shared by the built-in Admin policy. Never mutate it. */
export const ALL_PERMISSION_SET: ReadonlySet<string> = new Set(ALL_PERMISSION_CODES);

export function isKnownPermission(code: string): boolean {
  return PERMISSION_BY_CODE.has(code);
}

export function isSuperAdminOnly(code: string): boolean {
  return PERMISSION_BY_CODE.get(code)?.superAdminOnly === true;
}

/**
 * Add every dependency, drop super-admin-only codes and drop unknowns.
 *
 * Used when reading stored policies (an upgrade may remove a code) and after
 * validation when writing one. It always returns sorted, unique codes so two
 * equal policies store identical rows.
 */
export function normalizeGrants(codes: Iterable<string>): string[] {
  const out = new Set<string>();
  const queue: string[] = [];

  for (const code of codes) {
    if (!isKnownPermission(code) || isSuperAdminOnly(code)) continue;
    if (!out.has(code)) {
      out.add(code);
      queue.push(code);
    }
  }

  while (queue.length > 0) {
    const code = queue.pop()!;
    for (const dependency of PERMISSION_BY_CODE.get(code)?.dependsOn ?? []) {
      if (out.has(dependency) || isSuperAdminOnly(dependency)) continue;
      if (!isKnownPermission(dependency)) continue;
      out.add(dependency);
      queue.push(dependency);
    }
  }

  return [...out].sort();
}

/**
 * What a policy grants at runtime. The built-in Admin policy is always every
 * known code — including super-admin-only actions — so an upgrade that adds a
 * permission cannot silently lock the owner out.
 */
export function effectivePermissions(policyId: string, stored: Iterable<string>): string[] {
  if (policyId === ADMIN_POLICY_ID) return [...ALL_PERMISSION_CODES];
  return normalizeGrants(stored);
}

/**
 * Normalize permissions stored on an account. Unlike policy grants, an account
 * may hold Admin-only codes (the Admin preset carries them), so nothing is
 * filtered out here — only unknown codes and duplicates, plus dependencies.
 */
export function normalizeAccountGrants(codes: Iterable<string>): string[] {
  const out = new Set<string>();
  const queue: string[] = [];

  for (const code of codes) {
    if (!isKnownPermission(code)) continue;
    if (!out.has(code)) {
      out.add(code);
      queue.push(code);
    }
  }

  while (queue.length > 0) {
    const code = queue.pop()!;
    for (const dependency of PERMISSION_BY_CODE.get(code)?.dependsOn ?? []) {
      if (out.has(dependency)) continue;
      if (!isKnownPermission(dependency)) continue;
      out.add(dependency);
      queue.push(dependency);
    }
  }

  return [...out].sort();
}

export function hasPermission(
  granted: Iterable<string> | null | undefined,
  code: PermissionCode,
): boolean {
  if (granted === null || granted === undefined) return false;
  for (const item of granted) if (item === code) return true;
  return false;
}

export interface GrantValidation {
  ok: boolean;
  /** Normalized grant set (dependencies included) when `ok`. */
  codes: string[];
  /** Human-readable reason when not `ok`. */
  error: string | null;
}

/** Validate a policy editor's submission before anything is stored. */
export function validateGrants(codes: unknown): GrantValidation {
  if (!Array.isArray(codes) || codes.some((code) => typeof code !== "string")) {
    return { ok: false, codes: [], error: "Izin harus berupa daftar kode." };
  }
  const seen = new Set<string>();
  for (const code of codes as string[]) {
    if (!isKnownPermission(code)) {
      return { ok: false, codes: [], error: `Izin tidak dikenal: ${code}` };
    }
    if (isSuperAdminOnly(code)) {
      return {
        ok: false,
        codes: [],
        error: `Izin ${code} hanya tersedia untuk kebijakan Admin.`,
      };
    }
    if (seen.has(code)) {
      return { ok: false, codes: [], error: `Izin ganda: ${code}` };
    }
    seen.add(code);
  }
  return { ok: true, codes: normalizeGrants(seen), error: null };
}
