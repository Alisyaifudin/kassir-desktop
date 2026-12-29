/**
 * Capture every user-facing page and the important action branches across both
 * form factors, and regenerate UI_SCREENSHOTS.md from the same manifest.
 *
 * Prerequisites:
 *   1. `bun run dev --host 127.0.0.1` (Vite on http://127.0.0.1:1420)
 *   2. a Chromium binary; set CHROMIUM_PATH or use the default below
 *
 * Run with: `bun capture.mjs`
 * Resume an interrupted/partial run with: `RESUME=1 bun capture.mjs`
 */
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { seedData } from "./seed.mjs";
import { EXTRA_FLOWS } from "./flows-extra.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../..");
const E2E_URL = "http://127.0.0.1:1420/e2e.html";
const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ||
  "/home/alisyaifudin/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const NOTE_PATH = join(HERE, "UI_SCREENSHOTS.md");
const RESUME = process.env.RESUME === "1";
const FLOW_FILTER = process.env.FLOWS ? new Set(process.env.FLOWS.split(",")) : null;
const VP_FILTER = process.env.VPS ? new Set(process.env.VPS.split(",")) : null;
const SKIP_BASE = process.env.SKIP_BASE === "1";
// States that are intentionally covered by another canonical capture in the
// same viewport; skip re-writing byte-identical duplicates from overlapping flows.
const SUPPRESS = new Set([
  "phone-390x844:pos-empty",
  "desktop-1440x900:pos-empty",
  "phone-390x844:restock-empty",
  "desktop-1440x900:restock-empty",
  "phone-390x844:products-default",
  "desktop-1440x900:products-default",
  "phone-390x844:products-table",
  "desktop-1440x900:combos-default",
  "phone-390x844:combos-default",
  "phone-390x844:combos-table",
  "phone-390x844:product-new-form",
  "desktop-1440x900:product-new-form",
  "phone-390x844:product-image-empty",
  "desktop-1440x900:product-image-empty",
  "phone-390x844:product-detail-info-stok-help",
  "phone-390x844:products-filter-open",
  "phone-390x844:combo-new-empty",
  "desktop-1440x900:combo-new-empty",
  "phone-390x844:combo-inactive-detail",
  "desktop-1440x900:combo-inactive-detail",
  "phone-390x844:extra-new-form",
  "desktop-1440x900:extra-new-form",
  "phone-390x844:extra-edit-ongkir",
  "desktop-1440x900:extra-edit-ongkir",
  "phone-390x844:categories-default",
  "desktop-1440x900:categories-default",
  "phone-390x844:categories-add-dialog-open",
  "desktop-1440x900:categories-add-dialog-open",
  "phone-390x844:record-credit-detail",
  "desktop-1440x900:record-credit-detail",
  "phone-390x844:record-receipt-default",
  "desktop-1440x900:record-receipt-default",
  "phone-390x844:record-edit-open",
  "desktop-1440x900:record-edit-open",
  "phone-390x844:records-row-selected",
  "phone-390x844:records-search-initial-extra",
  "desktop-1440x900:record-detail-scrolled-bottom",
  "phone-390x844:report-prompt-initial",
  "desktop-1440x900:report-prompt-initial",
  "phone-390x844:report-after-create",
  "desktop-1440x900:report-after-create",
  "phone-390x844:report-classifier-open",
  "desktop-1440x900:report-classifier-open",
  "phone-390x844:report-categories-add-open",
  "desktop-1440x900:report-categories-add-open",
  "desktop-1440x900:report-list-scrolled-bottom",
  "phone-390x844:money-add-pocket-open",
  "desktop-1440x900:money-add-pocket-open",
  "phone-390x844:money-history-populated",
  "desktop-1440x900:money-history-populated",
  "phone-390x844:money-history-settings-open",
  "desktop-1440x900:money-history-settings-open",
  "phone-390x844:money-history-add-entry-open",
  "desktop-1440x900:money-history-add-entry-open",
  "phone-390x844:debt-default",
  "desktop-1440x900:debt-default",
  "phone-390x844:master-cashier-list",
  "desktop-1440x900:master-cashier-list",
  "phone-390x844:master-customer-list",
  "desktop-1440x900:master-customer-list",
  "phone-390x844:master-method-list",
  "desktop-1440x900:master-method-list",
  "phone-390x844:master-social-list",
  "desktop-1440x900:master-social-list",
  "phone-390x844:master-cashier-add-open",
  "desktop-1440x900:master-cashier-add-open",
  "phone-390x844:master-customer-add-open",
  "desktop-1440x900:master-customer-add-open",
  "phone-390x844:master-social-add-open",
  "desktop-1440x900:master-social-add-open",
  "phone-390x844:transaction-empty",
  "desktop-1440x900:transaction-empty",
  "phone-390x844:transaction-entry-filled",
  "desktop-1440x900:transaction-entry-filled",
  "phone-390x844:transaction-note-sheet-filled",
  "phone-390x844:role-report-redirect",
  "desktop-1440x900:role-money-redirect",
  "desktop-1440x900:products-search-focus",
  "phone-390x844:analytics-products-in",
  "desktop-1440x900:analytics-products-in",
  "desktop-1440x900:home-menu-end",
  "desktop-1440x900:pos-payment",
  "desktop-1440x900:product-detail-history",
  "desktop-1440x900:analytics-cashflow-scrolled",
  "phone-390x844:home-menu-end",
  "phone-390x844:debt-open-record",
  "phone-390x844:pos-search-results",
  "desktop-1440x900:pos-search-results",
  "phone-390x844:restock-cart-one",
  "desktop-1440x900:restock-cart-one",
  "phone-390x844:restock-extras",
  "desktop-1440x900:restock-extras",
  "phone-390x844:restock-payment",
  "desktop-1440x900:restock-payment",
  "phone-390x844:setting-shop-cashier-toggled",
  "desktop-1440x900:setting-shop-cashier-toggled",
  "phone-390x844:network-default",
  "desktop-1440x900:network-default",
  "phone-390x844:setting-data-default",
  "desktop-1440x900:setting-data-default",
  "phone-390x844:setting-profile-default",
  "desktop-1440x900:setting-profile-default",
  "phone-390x844:debt-open-record",
  "desktop-1440x900:debt-open-record",
  "phone-390x844:analytics-profit-default",
  "phone-390x844:records-search-results-typed",
  "phone-390x844:role-money-redirect",
  "phone-390x844:analytics-payments-default",
]);


const VIEWPORTS = [
  { id: "phone-390x844", width: 390, height: 844, isPhone: true, label: "Phone" },
  { id: "desktop-1440x900", width: 1440, height: 900, isPhone: false, label: "Desktop" },
];
const BASE_VP = new Set(VIEWPORTS.map((v) => v.id));
const ACTION_VIEWPORTS = new Set(["phone-390x844", "desktop-1440x900"]);

const PAGE_ROUTES = [
  {
    group: "Beranda",
    slug: "home",
    path: "/",
    title: "Beranda — ringkasan hari ini (admin)",
    how: "Masuk sebagai Raisya lalu buka tab Beranda / hash #/.",
    expect:
      "Desktop: sapaan, 3 kartu ringkasan (Masuk/Keluar/Utang), ledger Transaksi hari ini, kartu Uang, dan grid tile Menu datar. Phone: sapaan + 2 tombol aksi, strip full-bleed 2 sel (Masuk/Keluar), lalu Menu bertingkat di atas PhoneDock 3 item; tanpa ledger/Uang/Utang.",
  },
  {
    group: "POS / Toko",
    slug: "pos",
    path: "/pos",
    title: "Toko / POS — keranjang kosong",
    how: "Masuk sebagai Raisya lalu buka tab Toko atau hash #/pos.",
    expect:
      "Desktop: tab transaksi, pencarian, tombol Manual, area katalog kosong, dan strip pembayaran di bawah. Phone: PhoneTopbar, pemilih tab transaksi, nav tahap Barang/Tambahan/Pembayaran, pencarian + baris Manual, keranjang kosong, dan PhoneDock 3 item.",
  },
  {
    group: "Stok / Restock",
    slug: "restock",
    path: "/restock",
    title: "Stok / Restock — keranjang pembelian kosong",
    how: "Buka hash #/restock atau menu Stok.",
    expect:
      "Tab draft pembelian, pencarian barang untuk dibeli, tombol Manual, dan bottom action Berikutnya. Phone menampilkan stage Barang/Tambahan/Pembayaran.",
  },
  {
    group: "Transaksi manual",
    slug: "transaction",
    path: "/transaction",
    title: "Transaksi manual — tab kosong",
    how: "Buka hash #/transaction atau menu Transaksi.",
    expect:
      "Grid nama/nilai baris pertama, tombol Baris Baru, pemilih metode, swap Masuk/Keluar, kasir, catatan, dan Simpan nonaktif.",
  },
  {
    group: "Produk",
    slug: "products",
    path: "/products",
    title: "Produk — katalog",
    how: "Buka hash #/products atau tab Produk.",
    expect:
      "Desktop: toolbar F1, Filter, Sort, arah, toggle grid/tabel; kartu/baris produk dengan harga, modal, stok, label Tidak terbit, dan tombol Tambah produk melayang. Phone: pencarian, Filter, Urutkan, arah; kartu teks selectable dengan thumbnail cover/initial square + tombol ExternalLink, tanpa toggle tampilan, pagination, dan FAB Tambah produk.",
  },
  {
    group: "Produk",
    slug: "product-new",
    path: "/products/new",
    title: "Produk — form Tambah Produk",
    how: "Dari /products klik tombol Tambah produk atau buka #/products/new.",
    expect:
      "Form tambah produk dengan section Informasi/Listing/Stok/Kategori/Nama Alternatif/Properti dan action Simpan/Batal; desktop memakai kartu flat-section dengan popover bantuan, phone memakai section flat full-width dengan PhoneSheet bantuan dan footer sticky.",
  },
  {
    group: "Produk",
    slug: "product-detail-info",
    path: "/products/p-kopi",
    title: "Produk — detail Info (Kopi Susu Gula Aren)",
    how: "Klik kartu Kopi Susu Gula Aren atau buka #/products/p-kopi.",
    expect:
      "Desktop: header nama + chip publish + Sinkronkan produk + tab Info/Gambar/Performa; form admin flat-section + Riwayat stok di kolom kanan. Phone: header nama + switch Terbit + tombol sync; tab Info/Riwayat/Gambar/Performa; form flat full-width dan bar aksi Urungkan/Ulangi/Hapus/Simpan.",
  },
  {
    group: "Produk",
    slug: "product-detail-image",
    path: "/products/p-kopi/image",
    title: "Produk — tab Gambar (galeri kosong)",
    how: "Buka #/products/p-kopi/image atau tab Gambar pada detail produk.",
    expect:
      "Panel galeri dengan preview, panah, strip thumbnail dan tile Tambah; seed browser tidak berisi file gambar sehingga tampil keadaan kosong siap tambah (desktop panel besar, phone kartu preview + strip).",
  },
  {
    group: "Produk",
    slug: "product-detail-performance",
    path: "/products/p-kopi/performance",
    title: "Produk — tab Performa (ringkasan + grafik)",
    how: "Buka #/products/p-kopi/performance atau tab Performa.",
    expect:
      "Pemilih rentang tanggal dan interval Hari/Minggu/Bulan, empat kartu ringkasan (Terjual/Omzet/Laba/Margin), serta grafik qty, omzet, laba, stok, dan listing.",
  },
  {
    group: "Riwayat",
    slug: "records",
    path: "/records",
    title: "Riwayat — daftar transaksi hari ini",
    how: "Buka tab Riwayat / hash #/records.",
    expect:
      "Header Masuk/Keluar, Filter, pencarian, kalender hari, daftar transaksi dengan split payment, total footer. Desktop: pane kanan kosong; tablet: split 260px; phone: daftar penuh.",
  },
  {
    group: "Riwayat",
    slug: "records-search",
    path: "/records/search",
    title: "Riwayat — Pencarian Komprehensif (kosong)",
    how: "Buka #/records/search atau tombol kaca pembesar di header Riwayat.",
    expect:
      "Header pencarian, rentang tanggal, mode Masuk/Keluar; desktop menampilkan tabel kosong dengan pesan 'Tidak ada yang cocok.', phone menampilkan empty state 'Mulai pencarian' sebelum query diisi.",
  },
  {
    group: "Riwayat",
    slug: "record-detail",
    path: "/records/r-sale-1",
    title: "Riwayat — detail transaksi berlapis (r-sale-1)",
    how: "Klik transaksi pagi 58.000 atau buka #/records/r-sale-1.",
    expect:
      "Ledger lengkap: identitas, dua listing (dengan Modal), dua biaya (Ongkir & Kemasan), split Tunai 30.000 + QRIS 28.000, aksi Edit/Jadikan Transaksi/Hapus, dan tab Detail/Resi. Phone: topbar Detail Transaksi, section flat, sheet aksi; desktop: dialog/tab standar.",
  },
  {
    group: "Laporan",
    slug: "report",
    path: "/report",
    title: "Laporan — prompt Buat laporan",
    how: "Buka #/report atau menu Laporan (khusus admin).",
    expect:
      "Desktop: rail hari dengan transaksi dan badge arah, counter baris belum jelas, header Klasifikasi/Laporan + stepper tanggal, panel kanan 'Belum ada laporan' dengan tombol Buat laporan. Phone: segmented Klasifikasi/Laporan, stepper, counter, daftar kartu rekaman, dan bottom bar Buat laporan.",
  },
  {
    group: "Laporan",
    slug: "report-categories",
    path: "/report/categories",
    title: "Laporan — Kategori Laporan",
    how: "Buka #/report/categories atau tombol Kategori di header Laporan.",
    expect:
      "Daftar 7 kategori bawaan (berbadge bawaan, tanpa tombol hapus) yang bisa diurutkan dan diganti namanya.",
  },
  {
    group: "Uang",
    slug: "money",
    path: "/money",
    title: "Uang — kartu kantong",
    how: "Buka tab Uang / hash #/money (admin).",
    expect:
      "Desktop: grid kartu kantong dapat diurutkan (drag handle) dengan saldo dan waktu update, FAB Tambah kantong baru. Phone: kartu Ringkasan 3 tile (Simpanan/Utang/Selisih), daftar kartu kantong, info card, dan FAB Tambah kantong.",
  },
  {
    group: "Uang",
    slug: "money-history",
    path: "/money/p-cash",
    title: "Uang — riwayat Kas Toko",
    how: "Klik kartu Kas Toko atau buka #/money/p-cash.",
    expect:
      "Header kantong, rentang tanggal, tabel catatan keuangan (No/Hari/Tanggal/Waktu/Nilai/Catatan/Aksi; nilai negatif saat ini tampil Rp-...), dan FAB Tambah catatan baru.",
  },
  {
    group: "Analisis",
    slug: "analytics-cashflow",
    path: "/analytics",
    title: "Analisis — Arus kas",
    how: "Buka #/analytics atau menu Analisis.",
    expect:
      "Rail 6 pertanyaan, preset 7/30/90 hari + Bulan/Tahun, date range, interval, kartu omzet/pengeluaran, dan grafik arus kas.",
  },
  {
    group: "Analisis",
    slug: "analytics-profit",
    path: "/analytics/profit",
    title: "Analisis — Laba",
    how: "Buka #/analytics/profit atau pilih Laba di rail.",
    expect:
      "Ringkasan Laba kotor/Rasio laba/Omzet, grafik laba per periode, dan panel Penaksiran laba (desktop inline; phone di bawah fold).",
  },
  {
    group: "Analisis",
    slug: "analytics-products",
    path: "/analytics/products",
    title: "Analisis — Produk",
    how: "Buka #/analytics/products atau pilih Produk di rail.",
    expect:
      "Ringkasan omzet/laba/produk, toggle Masuk/Keluar, dan tabel produk terlaris; catatan: pada desktop topbar tab Produk ikut tersorot karena cocok prefix /products.",
  },
  {
    group: "Analisis",
    slug: "analytics-time",
    path: "/analytics/time",
    title: "Analisis — Waktu (satu minggu)",
    how: "Buka #/analytics/time atau pilih Waktu di rail.",
    expect:
      "Pemilih minggu, ringkasan jam/hari tersibuk, histogram transaksi per jam, dan slider jam (seed memakai jendela 0–23 agar data seed terlihat).",
  },
  {
    group: "Analisis",
    slug: "analytics-payments",
    path: "/analytics/payments",
    title: "Analisis — Pembayaran",
    how: "Buka #/analytics/payments atau pilih Pembayaran di rail.",
    expect:
      "Diterima/Lunas, komposisi pembayaran per metode (Tunai, QRIS, Transfer, Debit), dan daftar metode dengan nama lengkap.",
  },
  {
    group: "Analisis",
    slug: "analytics-network",
    path: "/network",
    title: "Analisis — Jaringan produk",
    how: "Buka #/network atau pilih Jaringan di rail.",
    expect:
      "Grafik/daftar pasangan produk yang sering dibeli bersama; pada harness browser backend graph tidak dimock sehingga phone dapat menampilkan state error Gagal memuat jaringan.",
  },
  {
    group: "Utang",
    slug: "debt",
    path: "/debt",
    title: "Utang — daftar piutang pelanggan",
    how: "Buka #/debt atau menu Utang.",
    expect:
      "Ringkasan total utang dan daftar dua transaksi kredit (46.000 dan 75.000) dengan tautan buka catatan; phone memakai judul catatan (mis. 'Belum dibayar'/'Utang warung') dan tidak menampilkan nama pelanggan.",
  },
  {
    group: "Data master",
    slug: "cashier",
    path: "/cashier",
    title: "Kasir — daftar akun",
    how: "Buka #/cashier atau menu Kasir (admin).",
    expect: "Daftar akun Raisya (Admin) dan Budi (User) dengan kontrol hapus, serta tombol Tambah Kasir.",
  },
  {
    group: "Data master",
    slug: "customer",
    path: "/customer",
    title: "Pelanggan — daftar pelanggan",
    how: "Buka #/customer atau menu Pelanggan (admin).",
    expect: "Empat pelanggan (Budi, Siti, Ani, Dedi) dengan nama/telepon bisa diedit dan tombol Tambah Pelanggan.",
  },
  {
    group: "Data master",
    slug: "method",
    path: "/method",
    title: "Metode Pembayaran — daftar metode",
    how: "Buka #/method atau menu Metode (admin).",
    expect: "Tab jenis metode dan daftar metode bernama dengan nilai bawaan; tombol Tambah di kanan bawah.",
  },
  {
    group: "Data master",
    slug: "social",
    path: "/social",
    title: "Kontak Media Sosial — daftar kontak",
    how: "Buka #/social atau menu Kontak (admin).",
    expect: "Tabel Kontak/Isian berisi WhatsApp, Instagram, Toko Online yang bisa diedit, serta tombol Tambah.",
  },
  {
    group: "Biaya Lainnya",
    slug: "extras",
    path: "/extras",
    title: "Biaya Lainnya — daftar preset",
    how: "Buka #/extras atau menu Biaya Lainnya.",
    expect:
      "Pencarian Cari..., tombol Tambah Biaya Lainnya, dan tabel 4 preset (Diskon Member persen, Kemasan, Ongkir, Titipan).",
  },
  {
    group: "Biaya Lainnya",
    slug: "extras-new",
    path: "/extras/new",
    title: "Biaya Lainnya — Tambah biaya",
    how: "Dari /extras klik Tambah Biaya Lainnya atau buka #/extras/new.",
    expect: "Form Detail biaya (Nama, Jenis Persen/Angka, Nilai, Dual) dengan tombol Batal/Simpan.",
  },
  {
    group: "Biaya Lainnya",
    slug: "extras-edit",
    path: "/extras/e-ongkir",
    title: "Biaya Lainnya — Edit Ongkir",
    how: "Klik baris Ongkir atau buka #/extras/e-ongkir.",
    expect: "Form edit berisi Ongkir/5.000/Angka dan tombol Hapus; perubahan berlaku untuk transaksi berikutnya.",
  },
  {
    group: "Kategori",
    slug: "categories",
    path: "/categories",
    title: "Kategori — daftar kategori produk",
    how: "Buka #/categories atau menu Kategori (admin).",
    expect: "Daftar Minuman, Makanan, Sembako, Kebersihan yang bisa diedit/dihapus, dan tombol Tambah.",
  },
  {
    group: "Kombo",
    slug: "combos",
    path: "/combos",
    title: "Kombo — katalog paket",
    how: "Buka #/combos atau menu Kombo (admin).",
    expect:
      "Toolbar pencarian/filter/urut/toggle tampilan; kartu Paket Kopi Hemat (Aktif, 2 listing, 1 tambahan) dan Paket Lama (Nonaktif); tombol Buat combo.",
  },
  {
    group: "Kombo",
    slug: "combo-new",
    path: "/combos/new",
    title: "Kombo — Combo baru",
    how: "Dari /combos klik Buat combo atau buka #/combos/new.",
    expect:
      "Form nama kombo, Pengaturan, grid Cari listing..., footer total dan Simpan. Belum ada listing terpilih.",
  },
  {
    group: "Kombo",
    slug: "combo-edit",
    path: "/combos/combo-hemat",
    title: "Kombo — ubah Paket Kopi Hemat",
    how: "Klik kartu Paket Kopi Hemat atau buka #/combos/combo-hemat.",
    expect:
      "Form terisi: Kopi Susu Botol diskon 10% (Rp16.200), Roti Bakar Cokelat (Rp15.000), ringkasan Tambahan → 1 dipilih (Kemasan), tombol Pengaturan/Hapus, dan footer total Rp33.200.",
  },
  {
    group: "Pengaturan",
    slug: "setting",
    path: "/setting",
    title: "Pengaturan — hub",
    how: "Buka tab Pengaturan / hash #/setting.",
    expect:
      "Kartu akun Raisya (Admin, ID perangkat dev-ui-docs-001), daftar Profil/Toko/Data/Gambar/Sinkronisasi/Printer/Aktivitas, serta Mode gelap dan Perbesaran (disembunyikan bila layar terlalu kecil).",
  },
  {
    group: "Pengaturan",
    slug: "setting-activity",
    path: "/setting/activity",
    title: "Pengaturan — Aktivitas",
    how: "Buka #/setting/activity atau baris Aktivitas (admin).",
    expect:
      "Desktop: FilterBar (Cari, preset tanggal, Dari/Sampai, Pelaku, Grup aksi, Hasil, Sumber, Reset), tabel Riwayat Aktivitas dengan baris yang bisa diperluas dan paginasi, serta panel Arsip dengan tombol Arsipkan…. Phone: pencarian + tombol Filter (bottom sheet), kartu linimasa per hari, dan panel Arsip.",
  },
  {
    group: "Pengaturan",
    slug: "setting-profile",
    path: "/setting/profile",
    title: "Pengaturan — Profil",
    how: "Buka #/setting/profile atau baris Profil.",
    expect: "Sidebar pengaturan (desktop >= xl), panel Nama dan Kata Sandi dengan tombol Simpan masing-masing.",
  },
  {
    group: "Pengaturan",
    slug: "setting-shop",
    path: "/setting/shop",
    title: "Pengaturan — Toko",
    how: "Buka #/setting/shop atau baris Toko.",
    expect:
      "Form identitas toko terisi Warung Sumber Rejeki/Jl. Melati No. 12, Deskripsi Atas/Bawah, checkbox Tampilkan Nama Kasir, dan Simpan.",
  },
  {
    group: "Pengaturan",
    slug: "setting-data",
    path: "/setting/data",
    title: "Pengaturan — Data",
    how: "Buka #/setting/data atau baris Data.",
    expect: "Panel Cadangan, Unduh Data (produk/riwayat), dan Unggah Data (produk/riwayat) beserta catatan token tidak ikut cadangan.",
  },
  {
    group: "Pengaturan",
    slug: "setting-image",
    path: "/setting/image",
    title: "Pengaturan — Gambar",
    how: "Buka #/setting/image atau baris Gambar.",
    expect:
      "Halaman optimasi gambar. Di harness browser, perintah Tauri image_optimize_plan belum dimock sehingga panel menampilkan state gagal; di aplikasi native panel menampilkan statistik berkas.",
  },
  {
    group: "Pengaturan",
    slug: "setting-sync",
    path: "/setting/sync",
    title: "Pengaturan — Sinkronisasi (idle)",
    how: "Buka #/setting/sync atau baris Sinkronisasi.",
    expect:
      "Tiga panel (1. Server, 2. Sinkronisasi, 3. Sinkronisasi Langsung), tombol Sinkronisasi/Sinkronisasi Ulang nonaktif karena belum ada token, status Siap, dan ringkasan 10 grup/Cara kerja sinkronisasi dalam details terlipat.",
  },
  {
    group: "Pengaturan",
    slug: "setting-printer",
    path: "/setting/printer",
    title: "Pengaturan — Printer",
    how: "Buka #/setting/printer atau baris Printer.",
    expect:
      "Pemilih printer (di harness browser gagal membaca daftar printer), input Lebar Struk 58 mm, dan tombol Tes Cetak. Di native daftar printer sistem muncul.",
  },
  {
    group: "Produk",
    slug: "product-detail-history",
    path: "/products/p-kopi/history",
    title: "Produk — Riwayat stok (tab phone / Info desktop)",
    how: "Buka #/products/p-kopi/history.",
    expect:
      "Phone: tab Riwayat aktif berisi filter Semua/Masuk/Keluar, daftar pergerakan stok, dan tombol Muat lebih banyak bila perlu; Desktop: rute /history dipetakan ke tab Info (riwayat ada di kolom kanan).",
  },
  {
    group: "Produk",
    slug: "product-detail-unpublished",
    path: "/products/p-kopi-hitam",
    title: "Produk — detail produk Tidak terbit (Kopi Hitam Tubruk)",
    how: "Buka #/products/p-kopi-hitam.",
    expect:
      "Header menampilkan status Tidak terbit; desktop chip publish nonaktif dan phone switch mati dengan label Tidak terbit; tab Info/Gambar/Performa (desktop) atau Info/Riwayat/Gambar/Performa (phone).",
  },
  {
    group: "Riwayat",
    slug: "record-detail-credit",
    path: "/records/r-credit-1?tab=detail",
    title: "Riwayat — detail transaksi kredit (r-credit-1, Siti Rahma)",
    how: "Buka #/records/r-credit-1?tab=detail.",
    expect:
      "Detail kredit: status Kredit, metode pembayaran belum dibayar, pelanggan Siti Rahma, aksi Bayar Kredit/Hapus untuk admin (phone: bottom action sections).",
  },
  {
    group: "Riwayat",
    slug: "record-detail-purchase",
    path: "/records/r-purchase-1?tab=detail",
    title: "Riwayat — detail transaksi pembelian (r-purchase-1)",
    how: "Buka #/records/r-purchase-1?tab=detail.",
    expect:
      "Detail keluar/pembelian dengan pemasok, modal per baris (admin), pembayaran Transfer, dan total Rp102.000.",
  },
  {
    group: "Riwayat",
    slug: "record-detail-adjustment",
    path: "/records/r-adjustment-1?tab=detail",
    title: "Riwayat — detail penyesuaian manual tanpa barang (r-adjustment-1)",
    how: "Buka #/records/r-adjustment-1?tab=detail.",
    expect:
      "Catatan manual dengan biaya Biaya sewa dan Tunai, tanpa listing barang; tombol Jadikan Transaksi nonaktif bila tidak ada barang (desktop) / keterangan kosong phone.",
  },
  {
    group: "Uang",
    slug: "money-history-change",
    path: "/money/p-change",
    title: "Uang — riwayat Kas Kecil (kantong perubahan)",
    how: "Buka #/money/p-change.",
    expect:
      "Riwayat kantong bertipe perubahan: desktop tabel memuat kolom Selisih berwarna; phone kartu catatan menampilkan Selisih dan ringkasan Saldo/Masuk/Keluar.",
  },
  {
    group: "Kombo",
    slug: "combo-edit-inactive",
    path: "/combos/combo-lama",
    title: "Kombo — ubah Paket Lama (nonaktif)",
    how: "Buka #/combos/combo-lama.",
    expect:
      "Form Paket Lama berisi listing Teh Melati dan footer total/Simpan; status aktif/nonaktif berada di dialog Pengaturan combo (checkbox Tersedia di pencarian Toko), bukan switch inline di form.",
  },
];

const ACTION_FLOWS = [
  {
    group: "Login",
    slug: "login-flow",
    viewports: "all",
    async run(page, vp, cap) {
      await page.getByRole("button", { name: /Raisya/ }).waitFor({ state: "visible" });
      await page.waitForTimeout(300);
      await cap({
        group: "Login",
        slug: "login-accounts",
        title: "Login — daftar akun",
        route: "#/login",
        how: "Buka e2e.html tanpa sesi (fresh context) dengan seed akun Raisya admin dan Budi user.",
        expect:
          "Satu layar login: kartu akun Raisya (Admin) dan Budi (Kasir) pada daftar Pilih Akun, field Kata sandi, dan tombol Masuk nonaktif sampai akun dipilih. Kartu tersusun 2 kolom di layar lebar / 1 kolom di phone.",
      });
      await page.getByRole("button", { name: /Raisya/ }).click();
      await page.getByLabel(/^kata sandi$/i).waitFor({ state: "visible" });
      await page.waitForTimeout(150);
      await cap({
        group: "Login",
        slug: "login-password",
        title: "Login — akun dipilih, fokus ke kata sandi",
        route: "#/login",
        how: "Pada layar akun, klik kartu 'Raisya'.",
        expect:
          "Kartu Raisya (Admin) tersorot sebagai akun terpilih, fokus berpindah ke field Kata sandi, dan tombol Masuk menjadi aktif. Tidak ada langkah terpisah; akun dan kata sandi berada di form yang sama.",
      });
      await page.getByLabel(/^kata sandi$/i).fill("salah-password");
      await page.getByRole("button", { name: /masuk/i }).click();
      await page.waitForTimeout(500);
      await cap({
        group: "Login",
        slug: "login-error",
        title: "Login — kata sandi salah",
        route: "#/login",
        how: "Dari layar kata sandi, isi 'salah-password' lalu klik Masuk.",
        expect:
          "Operasi login ditolak; pesan 'Kata sandi salah' tampil di form dan layar tetap di /login dengan fokus pada input kata sandi.",
      });
      await page.getByLabel(/^kata sandi$/i).fill("123456");
      await page.getByRole("button", { name: /masuk/i }).click();
      await page.waitForFunction(() => !location.hash.includes("/login"));
      await page.waitForTimeout(500);
    },
  },

  {
    group: "Beranda",
    slug: "home-flow",
    actionsOnly: true,
    async run(page, vp, cap) {
      await go(page, "/");
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        const main = document.querySelector("main");
        if (main) main.scrollTo({ top: main.scrollHeight });
      });
      await page.waitForTimeout(300);
      await cap({
        group: "Beranda",
        slug: "home-menu-scrolled",
        title: "Beranda — bagian menu (setelah scroll)",
        route: "#/",
        how: "Buka Beranda lalu scroll main hingga bawah (atau ke heading Menu).",
        expect:
          "Desktop menampilkan grid tile Menu datar dengan shortcut Alt; phone menampilkan daftar bertingkat Transaksi/Katalog/Laporan & Uang/Data/Sistem yang dapat di-scroll (kartu terakhir dapat tertutup sebagian oleh PhoneDock pada batas scroll).",
      });
    },
  },

  {
    group: "POS / Toko",
    slug: "pos-flow",
    async run(page, vp, cap) {
      await go(page, "/pos");
      await page.waitForTimeout(650);
      const search = page.getByPlaceholder(/Cari barang/i);
      await search.fill("Kopi");
      await page.waitForTimeout(400);
      await cap({
        group: "POS / Toko",
        slug: "pos-listing-search",
        title: "POS — hasil pencarian katalog 'Kopi'",
        route: "#/pos?stage=listing",
        how: "Buka Toko, ketik 'Kopi' di Cari barang.",
        expect:
          "Kartu katalog Kopi Susu Botol (Rp18.000, kode 8991002101234) dan Kopi Susu 6 Botol muncul; di phone kartu katalog compact dan tombol Manual sejajar pencarian.",
      });
      if (vp.isPhone) {
        await page
          .getByRole("button", { name: /^Tambah Kopi Susu Botol|^Kopi Susu Botol/ })
          .first()
          .click();
      } else {
        await page.getByRole("button", { name: /^Kopi Susu Botol/ }).first().click();
      }
      await page.waitForTimeout(450);
      await cap({
        group: "POS / Toko",
        slug: "pos-cart-line",
        title: "POS — satu baris keranjang",
        route: "#/pos?stage=listing&draft=<baru>",
        how: "Dari hasil pencarian, klik kartu Kopi Susu Botol.",
        expect:
          "Satu baris masuk keranjang (qty 1, total Rp18.000). Phone: kartu baris ringkas dengan tombol Ubah baris 1 dan Hapus; desktop: grid 12 kolom dengan sel bisa diedit.",
      });
      if (vp.isPhone) {
        await page.getByRole("button", { name: "Ubah baris 1" }).click();
        await page.getByRole("dialog").waitFor({ state: "visible" });
        await page.waitForTimeout(200);
        await cap({
          group: "POS / Toko",
          slug: "pos-line-edit-dialog",
          title: "POS phone — dialog Ubah baris",
          route: "#/pos?stage=listing",
          how: "Di phone, pada kartu baris klik tombol pensil 'Ubah baris 1'.",
          expect:
            "Sheet Ubah baris menampilkan field Nama/Kuantitas/Harga/Kode/Satuan, tombol Diskon/Tambah diskon, tombol Hapus baris, dan footer Batal/Simpan; latar belakang redup.",
        });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
        await page.getByRole("button", { name: /Tab transaksi/ }).click();
        await page.getByRole("dialog").waitFor({ state: "visible" });
        await page.waitForTimeout(200);
        await cap({
          group: "POS / Toko",
          slug: "pos-tabs-dialog",
          title: "POS phone — dialog Tab transaksi",
          route: "#/pos?stage=listing",
          how: "Di phone, ketuk judul tab transaksi di bawah baris + (aria-label 'Tab transaksi (1 tab)').",
          expect:
            "Bottom sheet Tab transaksi berisi kartu tab 2 kolom (Tab 1 · aktif, 1 barang), tombol hapus per kartu, dan tombol Tab baru.",
        });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
      } else {
        await page.getByRole("button", { name: "Opsi transaksi" }).click();
        await page.getByRole("dialog").waitFor({ state: "visible" });
        await page.waitForTimeout(200);
        await cap({
          group: "POS / Toko",
          slug: "pos-options-dialog",
          title: "POS desktop — dialog Opsi transaksi",
          route: "#/pos?stage=listing",
          how: "Di desktop, klik tombol ikon tang Opsi transaksi di strip bawah.",
          expect:
            "Dialog Opsi transaksi menampilkan Presisi, Pelanggan (combobox), Waktu pembayaran, Catatan, FlipMode, dan Simpan keranjang.",
        });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
      }
      // Tambahan stage
      if (vp.isPhone) {
        await page.getByRole("button", { name: /Tambahan/ }).first().click();
        await page.waitForTimeout(250);
      } else {
        await page.getByRole("button", { name: /Tambahan/ }).first().click();
        await page.waitForTimeout(250);
      }
      const extraSearch = page.getByPlaceholder(/Cari biaya tambahan/i);
      await extraSearch.fill("Ongkir");
      await page.waitForTimeout(300);
      if (vp.isPhone) {
        await page.getByRole("button", { name: /Tambah biaya Ongkir/i }).first().click();
      } else {
        const option = page.getByRole("option", { name: /Ongkir/ }).first();
        await option.click();
      }
      await page.waitForTimeout(250);
      await cap({
        group: "POS / Toko",
        slug: "pos-extras",
        title: "POS — stage Tambahan dengan biaya Ongkir",
        route: "#/pos?stage=extra",
        how: "Klik stage/tombol Tambahan, ketik 'Ongkir' di Cari biaya tambahan..., lalu pilih hasil Ongkir.",
        expect:
          "Ongkir tampil sebagai baris biaya (Rp5.000) di grid Tambahan; total baris dan grand total ikut berubah; phone memakai daftar flat dengan divider 8px.",
      });
      if (vp.isPhone) {
        await page.getByRole("button", { name: /Pembayaran/ }).first().click();
        await page.waitForTimeout(400);
      } else {
        await page.waitForTimeout(250);
      }
      await cap({
        group: "POS / Toko",
        slug: "pos-payment",
        title: "POS phone — stage Pembayaran / POS desktop — panel pembayaran",
        route: "#/pos?stage=payment",
        how: "Phone: klik tab stage Pembayaran. Desktop: panel pembayaran selalu tampil di strip bawah setelah Tambahan diisi.",
        expect:
          "Phone: stage Pembayaran berisi accordion Info pembelian, kartu Pembayaran (Metode/Sumber dana/Jumlah bayar), ringkasan Dibayar/Kembalian atau Sisa, dan footer Bayar; desktop: strip bawah memuat Total, metode, opsi, Simpan, Bayar.",
      });
    },
  },

  {
    group: "Stok / Restock",
    slug: "restock-flow",
    async run(page, vp, cap) {
      await go(page, "/restock");
      await page.waitForTimeout(650);
      await page.getByPlaceholder(/Cari barang untuk dibeli/i).fill("Kopi");
      await page.waitForTimeout(350);
      await page.getByRole("button", { name: /Kopi Susu Botol/ }).first().click();
      await page.waitForTimeout(400);
      await cap({
        group: "Stok / Restock",
        slug: "restock-cart-line",
        title: "Restock — barang pembelian masuk keranjang",
        route: "#/restock?stage=listing",
        how: "Buka Stok, isi 'Kopi' di Cari barang untuk dibeli, klik kartu Kopi Susu Botol.",
        expect:
          "Baris pembelian Kopi Susu Botol masuk dengan harga beli/modal; Bottom menampilkan grand total dan tombol Berikutnya.",
      });
      await page.getByRole("button", { name: /Berikutnya/ }).click();
      await page.waitForTimeout(350);
      await cap({
        group: "Stok / Restock",
        slug: "restock-extras-stage",
        title: "Restock — stage Tambahan",
        route: "#/restock?stage=extras",
        how: "Dari goods, klik Berikutnya (phone: atau tab stage Tambahan).",
        expect:
          "Stage Tambahan menampilkan pencarian biaya tambahan dan grand total; tombol Sebelumnya/Berikutnya tetap tersedia.",
      });
      await page.getByRole("button", { name: /Berikutnya/ }).click();
      await page.waitForTimeout(450);
      await cap({
        group: "Stok / Restock",
        slug: "restock-payment-stage",
        title: "Restock — stage Pembayaran",
        route: "#/restock?stage=payment",
        how: "Klik Berikutnya sekali lagi (phone: atau tab Pembayaran).",
        expect:
          "Grid pembelian menampilkan metode pembayaran, opsi Kredit, kolom jumlah tender, serta tombol Bayar; supplier/pelanggan dapat diisi di stage ini.",
      });
    },
  },

  {
    group: "Transaksi manual",
    slug: "transaction-flow",
    async run(page, vp, cap) {
      await go(page, "/transaction");
      await page.waitForTimeout(850);
      if (vp.isPhone) {
        const row = page.getByRole("group", { name: "Baris transaksi 1" });
        const nama = row.getByLabel("Nama");
        await nama.fill("Ongkos kirim");
        await nama.press("Enter");
        const nilai = row.getByLabel("Nilai");
        await nilai.fill("25000");
        await nilai.press("Enter");
      } else {
        await editGrid(page, "Nama", 1, "Ongkos kirim");
        await editGrid(page, "Nilai", 1, "25000");
      }
      await cap({
        group: "Transaksi manual",
        slug: "transaction-filled",
        title: "Transaksi manual — baris terisi",
        route: "#/transaction?draft=<baru>",
        how: "Buka Transaksi, klik sel Nama baris 1 → ketik 'Ongkos kirim' → Enter; klik sel Nilai baris 1 → ketik 25000 → Enter.",
        expect:
          "Baris menampilkan Ongkos kirim dan Rp25.000, total menjadi Rp25.000; desktop menampilkan tombol Simpan, phone menampilkan tombol Lanjut di footer Tahap Entri.",
      });
      if (vp.isPhone) {
        await page.getByRole("button", { name: "Lanjut" }).click();
        await page.waitForTimeout(450);
      }
      await page.getByRole("button", { name: "Catatan", exact: true }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.getByRole("dialog").locator("textarea").fill("Titip nota ke Bu Sari");
      await page.waitForTimeout(200);
      await cap({
        group: "Transaksi manual",
        slug: "transaction-note-dialog",
        title: "Transaksi manual — dialog Catatan",
        route: "#/transaction?draft=<baru>",
        how: "Klik tombol Catatan di Bottom, isi textarea 'Titip nota ke Bu Sari'.",
        expect:
          "Dialog Catatan (desktop) / sheet Catatan (phone) terbuka dengan textarea terisi 'Titip nota ke Bu Sari' dan tombol Selesai (desktop) atau Batal/Simpan catatan (phone); tombol pemicu berubah menjadi Catatan (terisi) setelah disimpan.",
      });
      await page.keyboard.press("Escape");
    },
  },

  {
    group: "Produk",
    slug: "products-flow",
    async run(page, vp, cap) {
      await go(page, "/products");
      await page.waitForTimeout(750);
      if (!vp.isPhone) {
        await page.getByRole("button", { name: "Tampilan tabel" }).click();
        await page.waitForTimeout(350);
      }
      await cap({
        group: "Produk",
        slug: "products-table",
        title: "Produk — tampilan tabel",
        route: "#/products?view=table",
        how: "Buka Produk lalu klik toggle Tampilan tabel.",
        expect:
          "Tabel katalog dengan kolom produk/harga/modal/stok; produk ditarik tetap tampil dengan label Tidak terbit; horizontal scroll di phone dengan kolom nama sticky.",
      });
      await page.getByRole("button", { name: /^Filter/ }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(250);
      await cap({
        group: "Produk",
        slug: "products-filter-dialog",
        title: "Produk — dialog Filter",
        route: "#/products?view=table",
        how: "Klik tombol Filter di toolbar.",
        expect:
          "Dialog Filter menampilkan Jenis (retail/grosir), Kategori (combobox), Status, Stok, Margin, Reset, Selesai. Phone: bottom sheet; desktop: dialog tengah.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      if (!vp.isPhone) {
        await page.getByRole("button", { name: "Tampilan grid" }).click();
        await page.waitForTimeout(250);
      }
      await page.getByPlaceholder(/Cari produk/).fill("Kopi");
      await page.waitForTimeout(450);
      await cap({
        group: "Produk",
        slug: "products-search",
        title: "Produk — pencarian 'Kopi'",
        route: "#/products?q=Kopi",
        how: "Klik Tampilan grid, lalu ketik 'Kopi' di pencarian produk.",
        expect:
          "Hanya produk yang cocok (Kopi Susu Gula Aren, Kopi Hitam Tubruk yang Tidak terbit) yang tampil; URL memuat q=Kopi.",
      });
    },
  },

  {
    group: "Produk",
    slug: "product-detail-flow",
    async run(page, vp, cap) {
      await go(page, "/products/p-kopi");
      await page.waitForTimeout(850);
      if (vp.isPhone) {
        await page.getByRole("link", { name: "Riwayat", exact: true }).click();
        await page.waitForTimeout(450);
      }
      await page.getByRole("button", { name: "Keluar", exact: true }).click();
      await page.waitForTimeout(350);
      await cap({
        group: "Produk",
        slug: "product-detail-history-out",
        title: "Produk detail Info — filter Riwayat Keluar",
        route: "#/products/p-kopi",
        how: "Buka detail Kopi Susu Gula Aren, lalu klik tombol filter Riwayat 'Keluar'.",
        expect:
          "Riwayat stok kanan tersaring hanya pergerakan keluar (penjualan -2); heading section dan tombol Hitung ulang stok tetap terlihat. Phone menumpuk kolom sehingga Riwayat berada di bawah form.",
      });
      if (vp.isPhone) {
        await page.getByRole("link", { name: "Info", exact: true }).click();
        await page.waitForTimeout(400);
      }
      await page.getByRole("button", { name: "Info Stok" }).click();
      await page.waitForTimeout(200);
      await cap({
        group: "Produk",
        slug: "product-detail-help-popover",
        title: "Produk detail Info — popover bantuan section Stok",
        route: "#/products/p-kopi",
        how: "Klik tombol tanda tanya 'Info Stok' di header section Stok.",
        expect:
          "Desktop: popover Info Stok di dekat tombol; phone: bottom sheet Info Stok berisi penjelasan lot/modal per pcs dan tombol Mengerti.",
      });
      await page.keyboard.press("Escape");
    },
  },

  {
    group: "Produk",
    slug: "product-new-flow",
    async run(page, vp, cap) {
      await go(page, "/products/new");
      await page.waitForTimeout(750);
      await page.getByRole("button", { name: "Info Listing" }).click();
      await page.waitForTimeout(200);
      await cap({
        group: "Produk",
        slug: "product-new-help-popover",
        title: "Tambah Produk — popover bantuan section Listing",
        route: "#/products/new",
        how: "Buka #/products/new lalu klik tombol tanda tanya 'Info Listing'.",
        expect:
          "Desktop: popover Info Listing di dekat tombol; phone: bottom sheet Info Listing dengan judul, penjelasan, contoh, dan tombol Mengerti.",
      });
      await page.keyboard.press("Escape");
    },
  },

  {
    group: "Produk",
    slug: "product-performance-flow",
    async run(page, vp, cap) {
      await go(page, "/products/p-kopi/performance");
      await page.waitForTimeout(1100);
      await page.getByRole("button", { name: "Minggu", exact: true }).click();
      await page.waitForTimeout(900);
      await cap({
        group: "Produk",
        slug: "product-performance-week",
        title: "Produk Performa — interval Minggu",
        route: "#/products/p-kopi/performance",
        how: "Buka tab Performa, lalu klik tombol interval 'Minggu'.",
        expect:
          "Ringkasan tetap dan grafik qty/omzet/laba/stok/listing berubah ke agregasi mingguan; tombol Minggu aktif.",
      });
    },
  },

  {
    group: "Riwayat",
    slug: "records-flow",
    async run(page, vp, cap) {
      await go(page, "/records");
      await page.waitForTimeout(750);
      await page.locator("[data-record]").first().click();
      await page.waitForTimeout(500);
      await cap({
        group: "Riwayat",
        slug: "records-row-selected",
        title: "Riwayat — baris transaksi dipilih (preview ledger)",
        route: "#/records?selected=r-sale-1",
        how: "Buka Riwayat lalu klik baris transaksi pertama (transaksi pagi Raisya).",
        expect:
          "Desktop/tablet: pane kanan menampilkan ledger preview transaksi terpilih, baris kiri tetap ter-highlight. Phone: layer detail penuh dengan tombol kembali menutupi daftar.",
      });
      await go(page, "/records/search");
      await page.waitForTimeout(600);
      await page.getByPlaceholder("Cari").fill("Kopi");
      if (!vp.isPhone) {
        await page.getByRole("button", { name: "Cari transaksi" }).click();
      }
      await page.waitForTimeout(650);
      await cap({
        group: "Riwayat",
        slug: "records-search-results",
        title: "Riwayat — hasil Pencarian Komprehensif 'Kopi'",
        route: "#/records/search",
        how: "Buka Pencarian Komprehensif, ketik 'Kopi' di kolom Cari.",
        expect:
          "Daftar hasil pencarian menampilkan transaksi yang memuat listing Kopi, lengkap dengan tanggal, arah, dan total; hasil dapat diklik untuk membuka detail.",
      });
    },
  },

  {
    group: "Riwayat",
    slug: "record-detail-flow",
    async run(page, vp, cap) {
      await go(page, "/records/r-sale-1");
      await page.waitForTimeout(850);
      await page.getByRole("tab", { name: "Resi" }).click();
      await page.waitForTimeout(450);
      await cap({
        group: "Riwayat",
        slug: "record-receipt",
        title: "Riwayat — tab Resi (struk 400px)",
        route: "#/records/r-sale-1?tab=receipt",
        how: "Buka detail r-sale-1 lalu klik tab Resi.",
        expect:
          "Struk lebar 400px: header toko, nomor, kasir, daftar barang, biaya, ringkasan pembayaran Tunai+QRIS, sosial media, dan tombol cetak. Di phone struk bisa di-scroll horizontal.",
      });
      await page.getByRole("tab", { name: "Detail" }).click();
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: "Edit" }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(250);
      await cap({
        group: "Riwayat",
        slug: "record-edit-dialog",
        title: "Riwayat — dialog Sunting catatan",
        route: "#/records/r-sale-1?tab=detail",
        how: "Kembali ke tab Detail, lalu klik tombol Edit di shelf Aksi.",
        expect:
          "Dialog Sunting catatan berisi textarea catatan, tombol Simpan, dan bagian admin Ubah mode (pindah ke pengeluaran) sesuai peran Raisya.",
      });
      await page.keyboard.press("Escape");
    },
  },

  {
    group: "Laporan",
    slug: "report-flow",
    async run(page, vp, cap) {
      await go(page, "/report");
      await page.waitForTimeout(750);
      await page.getByRole("button", { name: "Buat laporan", exact: true }).click();
      await page.waitForTimeout(1100);
      await cap({
        group: "Laporan",
        slug: "report-created",
        title: "Laporan — setelah Buat laporan (baris diklasifikasi otomatis)",
        route: "#/report",
        how: "Buka Laporan, klik tombol Buat laporan di panel kanan.",
        expect:
          "Panel kanan berubah menjadi 'Belum ada yang dipilih / Pilih rekaman di sebelah kiri'; counter header berkurang menjadi baris tersisa yang belum jelas (biaya seperti Ongkir/Kemasan).",
      });
      if (vp.isPhone) {
        await page.getByRole("button", { name: /Rp102\.000/ }).first().click();
      } else {
        await page.getByRole("option").first().click();
      }
      await page.waitForTimeout(600);
      await cap({
        group: "Laporan",
        slug: "report-classifier",
        title: "Laporan — klasifikasi satu rekaman",
        route: "#/report?selected=r-purchase-1",
        how: "Klik baris rekaman pertama di rail kiri (pembelian 102.000).",
        expect:
          "Pane kanan menampilkan rekaman pembelian terpilih: daftar baris barang dengan sel Kategori bawaan Beli, navigasi Rek. x/y, dan tombol rekaman sebelumnya/berikutnya. Baris biaya pada rekaman lain memakai state guess/missing/chosen.",
      });
      if (vp.isPhone) {
        await page.getByRole("button", { name: "Kembali" }).first().click();
        await page.waitForTimeout(400);
      }
      await page.getByRole("button", { name: "Laporan", exact: true }).click();
      await page.waitForTimeout(800);
      await cap({
        group: "Laporan",
        slug: "report-viewer",
        title: "Laporan — tampilan laporan periode Hari",
        route: "#/report?view=laporan",
        how: "Klik tab Laporan di header.",
        expect:
          "Viewer laporan menampilkan ringkasan total/kategori, tombol Unduh PDF/JSON, dan peringatan baris belum diklasifikasi; pada layout phone saat ini baris tab periode berada di luar tinggi terlihat (terlipat), sedangkan desktop menampilkan tab periode di atas panel.",
      });
    },
  },

  {
    group: "Laporan",
    slug: "report-categories-flow",
    async run(page, vp, cap) {
      await go(page, "/report/categories");
      await page.waitForTimeout(600);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah kategori" : "Tambah", exact: !vp.isPhone }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Laporan",
        slug: "report-categories-add-dialog",
        title: "Kategori Laporan — dialog Tambah",
        route: "#/report/categories",
        how: "Buka /report/categories lalu klik tombol Tambah.",
        expect:
          "Dialog Kategori Laporan Tambah/Tambahkan Kategori: desktop berisi input Nama, deskripsi contoh, dan tombol Tambah nonaktif sampai nama diisi; phone memakai PhoneSheet Tambah kategori dengan footer Batal/Tambah.",
      });
    },
  },

  {
    group: "Uang",
    slug: "money-flow",
    async run(page, vp, cap) {
      await go(page, "/money");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah kantong" : "Tambah kantong baru" }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Uang",
        slug: "money-new-pocket-dialog",
        title: "Uang — dialog Tambah Kantong",
        route: "#/money",
        how: "Buka Uang lalu klik tombol + (aria-label Tambah kantong baru).",
        expect:
          "Dialog Tambah Kantong Keuangan Baru dengan field nama, jenis, dan tombol aksi. Phone: bottom sheet.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await go(page, "/money/p-cash");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah catatan" : "Tambah catatan baru" }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Uang",
        slug: "money-new-entry-dialog",
        title: "Uang — dialog Tambah Catatan Keuangan",
        route: "#/money/p-cash",
        how: "Buka riwayat Kas Toko lalu klik FAB + (aria-label Tambah catatan baru).",
        expect:
          "Dialog Tambah Catatan Keuangan Baru berisi field Nilai, pemilih Jenis catatan, textarea Catatan, dan tombol Tambah.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await page.getByRole("button", { name: "Pengaturan kantong" }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Uang",
        slug: "money-pocket-settings-dialog",
        title: "Uang — dialog Pengaturan Kantong",
        route: "#/money/p-cash",
        how: "Di riwayat kantong, klik tombol ikon gerigi Pengaturan kantong.",
        expect:
          "Dialog Pengaturan Kantong menampilkan pengaturan/opsi kantong (nama/jenis/upload) serta tombol hapus kantong; tidak ada perubahan yang dikonfirmasi di screenshot ini.",
      });
    },
  },

  {
    group: "Analisis",
    slug: "analytics-flow",
    async run(page, vp, cap) {
      await go(page, "/analytics");
      await page.waitForTimeout(1100);
      await page.getByRole("button", { name: "7 hari", exact: true }).click();
      await page.waitForTimeout(850);
      await cap({
        group: "Analisis",
        slug: "analytics-7d",
        title: "Analisis Arus kas — preset 7 hari",
        route: "#/analytics?preset=7d",
        how: "Buka Analisis lalu klik preset '7 hari'.",
        expect:
          "Tombol 7 hari aktif (aria-pressed), rentang tanggal berubah menjadi 7 hari terakhir, dan angka/grafik arus kas dirender ulang.",
      });
      await page.locator("header button").filter({ hasText: /–/ }).first().click();
      await page.waitForTimeout(300);
      await cap({
        group: "Analisis",
        slug: "analytics-date-range-picker",
        title: "Analisis — popover rentang tanggal kustom",
        route: "#/analytics?preset=7d",
        how: "Klik tombol rentang tanggal di header (teks berisi '–').",
        expect:
          "Desktop: popover dua kalender (awal/akhir); phone: sheet PhoneDateRange satu bulan dengan toggle Dari/Sampai, ringkasan rentang, dan tombol Hari Ini/Selesai.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await go(page, "/analytics/profit");
      await page.waitForTimeout(1000);
      await page.getByRole("button", { name: "Minggu", exact: true }).first().click();
      await page.waitForTimeout(800);
      await cap({
        group: "Analisis",
        slug: "analytics-profit-week",
        title: "Analisis Laba — interval Minggu",
        route: "#/analytics/profit",
        how: "Buka /analytics/profit lalu klik tombol interval 'Minggu'.",
        expect: "Grafik laba diagregasi mingguan; ringkasan laba kotor/bersih tetap tampil.",
      });
      await go(page, "/analytics/products");
      await page.waitForTimeout(900);
      const outBtn = page.getByRole("button", { name: "Keluar", exact: true }).first();
      if (await outBtn.count()) {
        await outBtn.click();
        await page.waitForTimeout(500);
      }
      await cap({
        group: "Analisis",
        slug: "analytics-products-out",
        title: "Analisis Produk — mode Keluar",
        route: "#/analytics/products",
        how: "Buka /analytics/products lalu klik toggle 'Keluar' (jika tersedia).",
        expect: "Tabel/ringkasan produk mengikuti arah Keluar atau menampilkan state default Produk.",
      });
      await go(page, "/analytics/time");
      await page.waitForTimeout(1100);
      await page.getByRole("button", { name: "Minggu berikutnya" }).click();
      await page.waitForTimeout(850);
      await cap({
        group: "Analisis",
        slug: "analytics-time-next-week",
        title: "Analisis Waktu — minggu berikutnya",
        route: "#/analytics/time?from=<+7h>",
        how: "Buka /analytics/time lalu klik tombol Minggu berikutnya.",
        expect:
          "Label rentang minggu maju 7 hari; bila minggu tersebut belum punya penjualan, tampil empty state Belum ada penjualan dengan info jendela jam yang dihitung.",
      });
      await go(page, "/analytics/payments");
      await page.waitForTimeout(900);
      await page.getByRole("button", { name: "7 hari", exact: true }).click();
      await page.waitForTimeout(650);
      await cap({
        group: "Analisis",
        slug: "analytics-payments-7d",
        title: "Analisis Pembayaran — preset 7 hari",
        route: "#/analytics/payments?preset=7d",
        how: "Buka /analytics/payments lalu klik preset '7 hari'.",
        expect: "Komposisi pembayaran 7 hari dengan nama metode lengkap (Tunai/QRIS/Transfer/Debit).",
      });
      await go(page, "/network");
      await page.waitForTimeout(900);
      const todayBtn = page.getByRole("button", { name: "Hari ini", exact: true });
      if (await todayBtn.count()) {
        await todayBtn.click();
        await page.waitForTimeout(600);
      }
      await cap({
        group: "Analisis",
        slug: "analytics-network-preset",
        title: "Analisis Jaringan — preset produk",
        route: "#/network",
        how: "Buka /network lalu pilih preset 'Hari ini' (jika tersedia).",
        expect:
          "Jaringan produk menampilkan pasangan produk yang sering dibeli bersama bila graph tersedia; harness browser menampilkan state error Gagal memuat jaringan.",
      });
    },
  },

  {
    group: "Utang",
    slug: "debt-flow",
    async run(page, vp, cap) {
      await go(page, "/debt");
      await page.waitForTimeout(700);
      await page.getByRole("button", { name: /^Urutkan menurut Total/ }).click();
      await page.waitForTimeout(300);
      await cap({
        group: "Utang",
        slug: "debt-sorted-total",
        title: "Utang — diurutkan menurut Total",
        route: "#/debt?sort-by=total&sort-dir=desc",
        how: "Buka Utang lalu klik header Total untuk mengurutkan menurut Total (arah awal desc).",
        expect:
          "Urutan baris berubah sesuai Total (naik/turun) dan aria-sort pada header mencerminkan arah; total utang tetap Rp121.000. Catatan: kartu phone memakai judul catatan rekaman, bukan nama pelanggan.",
      });
    },
  },

  {
    group: "Data master",
    slug: "master-data-flow",
    async run(page, vp, cap) {
      await go(page, "/cashier");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: /Tambah Kasir/ }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Data master",
        slug: "cashier-add-dialog",
        title: "Kasir — dialog Tambah Kasir",
        route: "#/cashier",
        how: "Buka Kasir lalu klik Tambah Kasir.",
        expect: "Dialog Tambah Kasir berisi field Nama dan tombol Tambahkan/Batal; phone bottom sheet.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await go(page, "/customer");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: /Tambah Pelanggan/ }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Data master",
        slug: "customer-add-dialog",
        title: "Pelanggan — dialog Tambah Pelanggan",
        route: "#/customer",
        how: "Buka Pelanggan lalu klik Tambah Pelanggan.",
        expect: "Dialog Tambah Pelanggan dengan field Nama dan No. Hp serta tombol Tambahkan/Batal.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await go(page, "/method");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah Metode" : "Tambah", exact: !vp.isPhone }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Data master",
        slug: "method-add-dialog",
        title: "Metode Pembayaran — dialog Tambah",
        route: "#/method",
        how: "Buka Metode lalu klik Tambah.",
        expect: "Dialog Tambahkan Jenis Pembayaran dengan input Nama, tombol Tambah, dan deskripsi.",
      });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await go(page, "/social");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah Kontak" : "Tambah", exact: !vp.isPhone }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Data master",
        slug: "social-add-dialog",
        title: "Kontak — dialog Tambah Kontak",
        route: "#/social",
        how: "Buka Kontak lalu klik Tambah.",
        expect: "Dialog Tambah Kontak dengan input Nama Kontak dan Isian Kontak, tombol Tambah.",
      });
    },
  },

  {
    group: "Biaya Lainnya",
    slug: "extras-flow",
    async run(page, vp, cap) {
      await go(page, "/extras");
      await page.waitForTimeout(650);
      await page.getByPlaceholder(vp.isPhone ? "Cari biaya..." : "Cari...").fill("Ongkir");
      await page.waitForTimeout(500);
      await cap({
        group: "Biaya Lainnya",
        slug: "extras-search",
        title: "Biaya Lainnya — pencarian 'Ongkir'",
        route: "#/extras?q=Ongkir",
        how: "Buka Biaya Lainnya lalu ketik 'Ongkir' di kolom Cari...",
        expect: "Tabel tersaring menampilkan hanya preset Ongkir (Angka 5.000).",
      });
      await go(page, "/extras/new");
      await page.waitForTimeout(650);
      await page.getByPlaceholder(/Ongkir, Biaya kemasan/).fill("Parkir");
      await page.waitForTimeout(250);
      await cap({
        group: "Biaya Lainnya",
        slug: "extras-new-filled",
        title: "Tambah biaya lainnya — field nama terisi",
        route: "#/extras/new",
        how: "Buka #/extras/new lalu isi field Nama dengan 'Parkir' (belum disimpan).",
        expect: "Form Tambah biaya menampilkan Nama 'Parkir', Jenis default, Nilai, Dual, dan tombol Simpan.",
      });
      await go(page, "/extras/e-ongkir");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: vp.isPhone ? "Hapus biaya ini" : "Hapus", exact: vp.isPhone }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Biaya Lainnya",
        slug: "extra-delete-dialog",
        title: "Edit biaya lainnya — dialog konfirmasi Hapus",
        route: "#/extras/e-ongkir",
        how: "Buka edit Ongkir lalu klik Hapus.",
        expect:
          "Konfirmasi hapus biaya (desktop: dialog; phone: sheet Hapus biaya?) menampilkan nama Ongkir yang akan dihapus serta Batal/Hapus.",
      });
    },
  },

  {
    group: "Kategori",
    slug: "category-flow",
    async run(page, vp, cap) {
      await go(page, "/categories");
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: vp.isPhone ? "Tambah Kategori" : "Tambah", exact: !vp.isPhone }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Kategori",
        slug: "categories-add-dialog",
        title: "Kategori — dialog Tambah Kategori",
        route: "#/categories",
        how: "Buka Kategori lalu klik Tambah.",
        expect:
          "Dialog/sheet tambah kategori berisi input Nama (phone: label Nama kategori), deskripsi contoh, dan tombol Batal/Tambah.",
      });
    },
  },

  {
    group: "Kombo",
    slug: "combos-flow",
    async run(page, vp, cap) {
      await go(page, "/combos");
      await page.waitForTimeout(750);
      if (!vp.isPhone) {
        await page.getByRole("button", { name: "Tampilan tabel" }).click();
        await page.waitForTimeout(300);
      }
      await cap({
        group: "Kombo",
        slug: "combos-table",
        title: "Kombo — tampilan tabel",
        route: "#/combos?view=table",
        how: "Buka Kombo lalu klik tombol Tampilan tabel (aria-label).",
        expect: "Tabel kombo menampilkan nama, status Aktif/Nonaktif, jumlah listing/tambahan, dan aksi ubah.",
      });
      await go(page, "/combos/new");
      await page.waitForTimeout(800);
      const comboSearch = page.getByPlaceholder("Cari listing...");
      if (await comboSearch.count()) {
        await comboSearch.fill("Kopi");
        await page.waitForTimeout(550);
      }
      await cap({
        group: "Kombo",
        slug: "combo-new-search",
        title: "Combo baru — mencari listing 'Kopi'",
        route: "#/combos/new",
        how: "Buka #/combos/new lalu ketik 'Kopi' pada kolom Cari listing...",
        expect:
          "Hasil pencarian listing combo muncul (Kopi Susu Botol, Kopi Susu 6 Botol); tombol Simpan tetap nonaktif karena belum ada listing dipilih.",
      });
      await go(page, "/combos/combo-hemat");
      await page.waitForTimeout(800);
      await page.getByRole("button", { name: vp.isPhone ? "Hapus combo" : "Hapus", exact: !vp.isPhone }).click();
      await page.getByRole("dialog").waitFor({ state: "visible" });
      await page.waitForTimeout(200);
      await cap({
        group: "Kombo",
        slug: "combo-delete-dialog",
        title: "Edit kombo — dialog Hapus combo",
        route: "#/combos/combo-hemat",
        how: "Buka edit Paket Kopi Hemat lalu klik Hapus.",
        expect:
          "Dialog Hapus combo menjelaskan combo dihapus dari pencarian Toko tanpa mengubah riwayat transaksi, dengan tombol Batal/Hapus.",
      });
    },
  },

  {
    group: "Pengaturan",
    slug: "activity-flow",
    async run(page, vp, cap) {
      await go(page, "/setting/activity");
      await page.waitForTimeout(850);
      await page.locator('button[aria-expanded="false"]').first().click();
      await page.waitForTimeout(300);
      await cap({
        group: "Pengaturan",
        slug: "setting-activity-expanded",
        title: vp.isPhone
          ? "Aktivitas phone — kartu aktivitas diperluas"
          : "Aktivitas — baris aktivitas diperluas",
        route: "#/setting/activity",
        how: "Buka Pengaturan → Aktivitas lalu klik baris/kartu aktivitas teratas untuk membuka detail.",
        expect:
          "Detail baris menampilkan tabel perubahan (Kolom/Sebelum/Sesudah) atau ringkasan payload, metadata ID/Entitas/Pelaku/Sumber & hasil, dan Data mentah JSON; di phone detail berada di bawah kartu.",
      });
      await page
        .getByPlaceholder(/Cari nama, entitas, atau aksi/)
        .fill("Kopi");
      await page.waitForTimeout(500);
      await cap({
        group: "Pengaturan",
        slug: "setting-activity-search",
        title: "Aktivitas — pencarian 'Kopi'",
        route: "#/setting/activity",
        how: "Ketik 'Kopi' di kolom Cari.",
        expect:
          "Linimasa tersaring menampilkan aktivitas yang menyebut produk Kopi seperti stok masuk dan perubahan nama produk; penghitung menampilkan jumlah baris yang cocok.",
      });
      if (vp.isPhone) {
        await page.getByRole("button", { name: "Filter", exact: true }).click();
        await page.getByRole("dialog").waitFor({ state: "visible" });
        await page.waitForTimeout(250);
        await cap({
          group: "Pengaturan",
          slug: "setting-activity-filter-sheet",
          title: "Aktivitas phone — sheet Filter aktivitas",
          route: "#/setting/activity",
          how: "Di phone, ketuk tombol Filter.",
          expect:
            "Bottom sheet Filter aktivitas berisi Pelaku, Grup aksi, Hasil, Sumber, Dari/Sampai, serta tombol Reset/Selesai.",
        });
        await page.keyboard.press("Escape");
      }
    },
  },

  {
    group: "Pengaturan",
    slug: "settings-flow",
    async run(page, vp, cap) {
      await go(page, "/setting");
      await page.waitForTimeout(700);
      await page.getByRole("switch").first().click();
      await page.waitForTimeout(450);
      await cap({
        group: "Pengaturan",
        slug: "setting-dark-hub",
        title: "Pengaturan — hub dalam Mode gelap",
        route: "#/setting",
        how: "Buka Pengaturan lalu klik switch 'Mode gelap' (tersimpan di localStorage).",
        expect:
          "Seluruh aplikasi beralih ke tema gelap; hub menampilkan kartu, baris tujuan, dan kontrol Tampilan dengan kontras gelap.",
      });
      await go(page, "/");
      await page.waitForTimeout(650);
      await cap({
        group: "Pengaturan",
        slug: "home-dark",
        title: "Beranda — tema gelap",
        route: "#/",
        how: "Setelah mengaktifkan Mode gelap di Pengaturan, kembali ke Beranda.",
        expect:
          "Beranda memakai token dark theme (latar gelap, kartu lebih terang, teks terang) pada topbar, kartu statistik, ledger, dan menu.",
      });
    },
  },

  {
    group: "Pengaturan",
    slug: "settings-sync-flow",
    async run(page, vp, cap) {
      await go(page, "/setting/sync");
      await page.waitForTimeout(750);
      await page.getByPlaceholder("https://kassir.example.workers.dev").fill("https://sync.contoh.id");
      await page.locator('input[type="password"]').first().fill("kst_contoh_token_rahasia");
      await page.waitForTimeout(200);
      await cap({
        group: "Pengaturan",
        slug: "setting-sync-filled",
        title: "Sinkronisasi — form server terisi (belum disimpan)",
        route: "#/setting/sync",
        how: "Buka Sinkronisasi lalu isi Alamat server 'https://sync.contoh.id' dan Token 'kst_contoh_token_rahasia' tanpa klik Simpan.",
        expect:
          "Field server/token terisi (token termasking), tombol Cek aktif, catatan 'Cek memakai token yang baru diketik', dan status token masih belum ada token tersimpan.",
      });
    },
  },

  {
    group: "Pengaturan",
    slug: "settings-shop-flow",
    async run(page, vp, cap) {
      await go(page, "/setting/shop");
      await page.waitForTimeout(750);
      const cashierToggle = vp.isPhone
        ? page.getByRole("switch", { name: /Tampilkan Nama Kasir/ }).first()
        : page.getByRole("checkbox", { name: /Tampilkan Nama Kasir/ }).first();
      await cashierToggle.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(250);
      await cashierToggle.click();
      await page.waitForTimeout(500);
      await cap({
        group: "Pengaturan",
        slug: "setting-shop-cashier-off",
        title: "Toko — Tampilkan Nama Kasir dinonaktifkan",
        route: "#/setting/shop",
        how: "Buka Toko lalu klik checkbox 'Tampilkan Nama Kasir' (langsung tersimpan).",
        expect: "Checkbox berubah menjadi tidak tercentang dan preferensi showCashier tersimpan; tidak ada tombol Simpan yang perlu ditekan untuk opsi ini.",
      });
    },
  },

  {
    group: "Pengaturan",
    slug: "settings-printer-flow",
    async run(page, vp, cap) {
      await go(page, "/setting/printer");
      await page.waitForTimeout(750);
      const width = page.locator(vp.isPhone ? "#phone-printer-width" : "#receipt-width");
      await width.fill("80");
      await page.waitForTimeout(200);
      await cap({
        group: "Pengaturan",
        slug: "setting-printer-width-80",
        title: "Printer — lebar struk diubah ke 80 mm (belum disimpan)",
        route: "#/setting/printer",
        how: "Buka Printer lalu isi input Lebar Struk (mm) dengan 80.",
        expect:
          "Input lebar struk menampilkan 80; daftar printer tetap menampilkan state gagal di harness browser; belum menekan tombol simpan/tes cetak.",
      });
    },
  },
];

// Keep the flow list explicit in source; base routes live in PAGE_ROUTES.
const ALL_FLOWS = [...ACTION_FLOWS, ...EXTRA_FLOWS];

const previousCaptures =
  RESUME && existsSync(join(HERE, "captures.json"))
    ? JSON.parse(readFileSync(join(HERE, "captures.json"), "utf8"))
    : [];
const captures = [...previousCaptures];
const failures = [];
const counters = new Map();
const capturedKeys = new Set(previousCaptures.map((c) => `${c.viewport}:${c.slug}`));
for (const capture of previousCaptures) {
  const prefix = Number(basename(capture.file).split("-")[0]);
  if (Number.isFinite(prefix)) {
    counters.set(capture.viewport, Math.max(counters.get(capture.viewport) ?? 0, prefix));
  }
}

function slugFile(vp, slug) {
  const next = (counters.get(vp.id) ?? 0) + 1;
  counters.set(vp.id, next);
  return `${String(next).padStart(3, "0")}-${slug}.png`;
}

function go(page, path, wait = 500) {
  return page
    .evaluate((p) => {
      window.location.hash = "#" + p;
    }, path)
    .then(() => page.waitForTimeout(wait));
}

async function editGrid(page, field, row, text) {
  await page.getByRole("gridcell", { name: `${field} baris ${row}` }).click();
  const input = page.getByRole("textbox", { name: `${field} baris ${row}` });
  await input.fill(text);
  await input.press("Enter");
}

function attachErrorLog(page, errors) {
  page.on("pageerror", (error) => errors.push(`PAGEERROR ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`CONSOLE ${message.text()}`);
  });
}

async function openApp(browser, vp, seed, { login = true, account = "Raisya" } = {}) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    colorScheme: "light",
    locale: "id-ID",
  });
  context.setDefaultTimeout(7000);
  const page = await context.newPage();
  const errors = [];
  attachErrorLog(page, errors);
  await page.addInitScript(
    ({ sql, storage }) => {
      window.__E2E_SEED_SQL__ = sql;
      window.__E2E_SEED_STORAGE__ = storage;
    },
    seed,
  );
  await page.goto(E2E_URL);
  await page.getByRole("button", { name: new RegExp(account) }).waitFor({ state: "visible", timeout: 20_000 });
  if (login) {
    await page.getByRole("button", { name: new RegExp(account) }).click();
    await page.getByLabel(/^kata sandi$/i).fill("123456");
    await page.getByRole("button", { name: /masuk/i }).click();
    await page.waitForFunction(() => !location.hash.includes("/login"), undefined, { timeout: 10_000 });
    await page.waitForTimeout(600);
  }
  return { context, page, errors };
}

function makeShot(vp, page) {
  return async (meta, wait = 0) => {
    if (wait > 0) await page.waitForTimeout(wait);
    if (SUPPRESS.has(`${vp.id}:${meta.slug}`)) return;
    if (meta.group === "Analisis") await page.waitForTimeout(1200);
    if (!String(meta.slug).includes("hover")) await page.mouse.move(2, 2);
    if (RESUME && capturedKeys.has(`${vp.id}:${meta.slug}`)) return;
    const slug = meta.slug;
    const filename = slugFile(vp, slug);
    const dir = join(HERE, vp.id);
    mkdirSync(dir, { recursive: true });
    const full = join(dir, filename);
    await page.screenshot({ path: full, animations: "disabled", caret: "hide" });
    const hash = await page.evaluate(() => location.hash);
    capturedKeys.add(`${vp.id}:${meta.slug}`);
    captures.push({
      ...meta,
      viewport: vp.id,
      viewportLabel: vp.label,
      width: vp.width,
      height: vp.height,
      file: relative(HERE, full),
      hash,
    });
    console.log(`  ✓ ${vp.id}/${filename}  (${meta.slug})`);
  };
}

function tableForNote(captures) {
  const byKey = new Map();
  for (const c of captures) {
    const key = c.slug;
    if (!byKey.has(key)) byKey.set(key, { meta: c, files: [] });
    byKey.get(key).files.push({ viewport: c.viewportLabel, file: c.file });
  }
  return byKey;
}

function buildNote({ startedAt, failures }) {
  const seed = seedData();
  const byKey = tableForNote(captures);
  const groups = new Map();
  for (const { meta, files } of byKey.values()) {
    const group = meta.group ?? "Lainnya";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ meta, files });
  }

  const routeChecks = PAGE_ROUTES.map((route) => {
    const files = VIEWPORTS.map((vp) => {
      const found = captures.find((c) => c.slug === route.slug && c.viewport === vp.id);
      return found ? "✓" : "—";
    });
    return `| \`${route.path}\` | ${files.join(" | ")} |`;
  });

  const lines = [];
  lines.push("# UI Screenshot Catalog");
  lines.push("");
  lines.push(
    `Generated by \`capture.mjs\` on ${new Date(startedAt).toISOString()}. ` +
      `App under test: the real React app booted through \`e2e.html\` with in-browser SQLite (all real migrations) and seeded localStorage preferences. ` +
      `Seed: \`seed.mjs\`. Screenshots: \`<viewport>/*.png\`. Manifest: \`captures.json\`.`,
  );
  lines.push("");
  lines.push("## Form factors");
  lines.push("");
  lines.push("| Folder | Viewport | Device class | Notes |");
  lines.push("| --- | --- | --- | --- |");
  lines.push("| `phone-390x844/` | 390 × 844 | Phone | `max-width: 29.999rem` → `useIsPhone`; PhoneTopbar/PhoneDock, stage nav, bottom sheets, phone FABs, 44px touch targets. |");
  lines.push("| `desktop-1440x900/` | 1440 × 900 | Desktop | Layout desktop penuh termasuk topbar, sidebar Pengaturan `xl`, split panes, dialog tengah. |");
  lines.push("");
  lines.push("## How to reproduce");
  lines.push("");
  lines.push("1. Start the Vite dev server from the repo root:");
  lines.push("   ```bash");
  lines.push("   bun run dev --host 127.0.0.1");
  lines.push("   ```");
  lines.push("2. Run the capture script (Chromium is driven by Playwright; set `CHROMIUM_PATH` if your install lives elsewhere):");
  lines.push("   ```bash");
  lines.push("   bun capture.mjs");
  lines.push("   ```");
  lines.push(
    `   The script boots the app fresh for each action flow, seeds SQL/localStorage via \`window.__E2E_SEED_SQL__\` and \`window.__E2E_SEED_STORAGE__\`, logs in as **Raisya / 123456** (admin), and writes PNGs plus \`captures.json\` and this file.`,
  );
  lines.push("3. To inspect a state manually, open `http://127.0.0.1:1420/e2e.html#/<route>` after seeding or use the login screen; the seeded admin is **Raisya**, password **123456**; the cashier account is **Budi**, password **123456**.");
  lines.push("");
  lines.push("## Seed data (what makes the screens non-empty)");
  lines.push("");
  lines.push("- **Accounts:** `Raisya` (admin), `Budi` (user), both password `123456`.");
  lines.push("- **Catalogue:** 12 products including `Kopi Susu Gula Aren` (2 listings, 2 lots, properties, aliases, categories, stock journal), `Kopi Hitam Tubruk` unpublished (`Tidak terbit`), 4 categories, 4 extras (`Ongkir`, `Kemasan`, `Diskon Member` percent, `Titipan` dual), 2 combos (`Paket Kopi Hemat` active with component discount + extra, `Paket Lama` inactive).");
  lines.push("- **Records:** today has a split-payment sale `r-sale-1` (2 listings, 2 extras, Tunai 30.000 + QRIS 28.000), a QRIS sale `r-sale-2`, and a transfer purchase `r-purchase-1`; yesterday has credit sales `r-credit-1` (Siti Rahma 46.000) and `r-credit-2` (Ani Lestari 75.000), plus a hand-typed adjustment `r-adjustment-1`; 27 prior days supply sales/purchases for 30-day Analytics presets.");
  lines.push("- **Money:** pocket `Kas Toko` (p-cash), `Rekening BRI` (p-bank), `Kas Kecil` (p-change, type change) with entries; notes are relative to capture time (`now − N days/hours`).");
  lines.push("- **Preferences/localStorage:** shop `Warung Sumber Rejeki`, address `Jl. Melati No. 12, Bandung`, header/footer, `show-cashier=true`, theme `light`, Analytics hour window `[0, 23]`, printer `Thermal 58mm` width `58`, device id `dev-ui-docs-001`.");
  lines.push("- **Browser-harness caveats:** `e2e.html` mocks Tauri with `tauri-shim.ts`; commands not shimmed surface as explicit error states, notably **Pengaturan → Gambar** (`image_optimize_plan` unmocked) and **Printer** (native printer list unavailable). Report PDF rendering uses Rust in the real app; in the browser it shows the documented fallback state.");
  lines.push("");
  lines.push("## Coverage matrix — every page × every form factor");
  lines.push("");
  lines.push("| Route | phone | desktop |");
  lines.push("| --- | --- | --- |");
  lines.push(...routeChecks);
  lines.push("");
  lines.push(
    "`/login` is covered by the Login action flow at both viewports (three states: account list, password form, wrong-password error). " +
      "Action branches below are captured at **phone 390×844** and **desktop 1440×900**, including phone-only and desktop-only branches. " +
      "DEV-only playground routes (`/dev/page-data`, `/dev/page-cache`) are intentionally excluded.",
  );
  lines.push("");
  lines.push("## Screenshot details");
  lines.push("");
  lines.push(
    "Each row lists the generated file(s) per viewport, the route/state, the exact interaction to reproduce it, and what the screenshot is documenting. " +
      "All flows log in as `Raisya` unless noted. Base pages are opened directly by hash after login; action flows start from a fresh seeded browser context so earlier actions do not leak state.",
  );
  for (const [group, entries] of groups) {
    lines.push("");
    lines.push(`### ${group}`);
    lines.push("");
    lines.push("| ID / files | Route / state | How to reach it | What it shows |");
    lines.push("| --- | --- | --- | --- |");
    for (const { meta, files } of entries) {
      const fileList = files
        .map((f) => `\`${f.file}\` (${f.viewport})`)
        .join("<br>");
      const route = meta.route ?? `\`${meta.hash ?? ""}\``;
      const id = `**${meta.title}**<br>\`${meta.slug}\`<br>${fileList}`;
      lines.push(`| ${id} | \`${route}\` | ${meta.how ?? "Buka route setelah login."} | ${meta.expect ?? meta.title} |`);
    }
  }
  lines.push("");
  if (failures.length > 0) {
    lines.push("## Capture warnings");
    lines.push("");
    lines.push("The following steps failed while generating this run; check the listed screenshots manually:");
    lines.push("");
    for (const failure of failures) lines.push(`- ${failure}`);
    lines.push("");
  }
  lines.push("## Notes for reviewers");
  lines.push("");
  lines.push("- **Desktop must remain unchanged:** compare desktop-1440x900 screenshots against tablet/small-desktop; desktop pages keep the original shell, topbar, spacing, 300px Riwayat split, POS bottom strip, and Settings sidebar (`xl`).");
  lines.push("- **Phone-specific behaviors:** bottom dock has exactly **Beranda, Toko, Pengaturan**; POS keeps its topbar; cart stages are Barang → Tambahan → Pembayaran; phone payment controls live inside the Pembayaran stage; phone cart entries use flat square cards with an **8px** divider; dialogs are bottom sheets (max 90dvh); touch targets are ≥44px where pointer is coarse.");
  lines.push("- **Response change / branches to check first:** `login-accounts` → `login-password` → `login-error`; POS `listing-search` → `cart-line` → `line-edit-dialog`/`options-dialog` → `tabs-dialog` → `extras` → `payment`; Restock goods → extras → payment; Products grid/table/filter/search/help popovers; Riwayat list → selected preview → receipt → edit dialog; Report prompt → created → classifier → viewer; Money cards → history → dialogs; Analytics 7d/date picker → each rail page → time next-week; Settings light → dark → shop cashier toggle → sync filled → printer width.");
  lines.push("- **Seed-time dependence:** \"today\" screens depend on timestamps relative to when the seed module was imported. Re-running the capture regenerates all timestamps and therefore the date labels, but the same rows/routes/handles remain.");
  lines.push("");
  return lines.join("\n");
}

async function main() {
  mkdirSync(HERE, { recursive: true });
  if (!RESUME) {
    for (const vp of VIEWPORTS) {
      const dir = join(HERE, vp.id);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
    }
  } else {
    for (const vp of VIEWPORTS) mkdirSync(join(HERE, vp.id), { recursive: true });
  }
  const seed = seedData();
  // Migration 66 turns PRAGMA foreign_keys OFF and never restores it; re-enable
  // it before app boot just as sqlx keeps it ON for the app's lifetime.
  seed.sql.push("PRAGMA foreign_keys = ON;");
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH, headless: true });
  const startedAt = Date.now();

  try {
    for (const vp of VIEWPORTS) {
      if (VP_FILTER && !VP_FILTER.has(vp.id)) continue;
      console.log(`\n=== ${vp.id} (${vp.width}×${vp.height}) ===`);

      // 1. Login flow (unauthenticated fresh context) at every viewport.
      const wantLogin = !FLOW_FILTER || FLOW_FILTER.has("login-flow") || FLOW_FILTER.has("Login");
      if (wantLogin && !SKIP_BASE) {
        const loginFlow = ALL_FLOWS.find((flow) => flow.group === "Login");
        const { context, page, errors } = await openApp(browser, vp, seed, { login: false });
        try {
          await loginFlow.run(page, vp, makeShot(vp, page));
        } catch (error) {
          failures.push(`${vp.id} login-flow: ${error.message}`);
          console.error(`  ✗ login-flow: ${error.message}`);
        } finally {
          if (errors.some((e) => e.includes("PAGEERROR"))) {
            failures.push(`${vp.id} login-flow page errors: ${errors.join("; ")}`);
          }
          await context.close();
        }
      }

      // 2. Base route sweep on one logged-in context.
      if (!SKIP_BASE) {
        const { context, page, errors } = await openApp(browser, vp, seed);
        const shot = makeShot(vp, page);
        for (const route of PAGE_ROUTES) {
          try {
            await go(page, route.path, route.path.startsWith("/analytics") || route.path === "/network" ? 1250 : 650);
            if (route.path.includes("/performance")) await page.waitForTimeout(300);
            await shot({
              group: route.group,
              slug: route.slug,
              title: route.title,
              route: `#${route.path}`,
              how: route.how,
              expect: route.expect,
            });
          } catch (error) {
            failures.push(`${vp.id} ${route.path}: ${error.message}`);
            console.error(`  ✗ ${route.path}: ${error.message}`);
          }
        }
        if (errors.some((e) => e.includes("PAGEERROR"))) {
          failures.push(`${vp.id} base sweep page errors: ${errors.join("; ")}`);
        }
        await context.close();
      }

      // 3. Action branches at phone + desktop (fresh context per flow).
      if (ACTION_VIEWPORTS.has(vp.id)) {
        for (const flow of ALL_FLOWS) {
          if (flow.group === "Login") continue;
          if (flow.only === "phone" && !vp.isPhone) continue;
          if (flow.only === "desktop" && vp.isPhone) continue;
          if (FLOW_FILTER && !FLOW_FILTER.has(flow.slug) && !FLOW_FILTER.has(flow.group)) continue;
          let context;
          try {
            const opened = await openApp(browser, vp, seed, {
              account: flow.asUser ? "Budi" : "Raisya",
            });
            context = opened.context;
            const shot = makeShot(vp, opened.page);
            await flow.run(opened.page, vp, shot, opened.errors);
            if (opened.errors.some((e) => e.includes("PAGEERROR"))) {
              failures.push(`${vp.id} ${flow.slug} page errors: ${opened.errors.join("; ")}`);
            }
          } catch (error) {
            failures.push(`${vp.id} ${flow.slug}: ${error.message}`);
            console.error(`  ✗ ${flow.slug}: ${error.message}`);
          } finally {
            if (context) await context.close().catch(() => undefined);
          }
        }
      }
    }
  } finally {
    await browser.close();
  }

  captures.sort((a, b) => {
    const ai = a.file.localeCompare(b.file);
    return ai !== 0 ? ai : 0;
  });
  writeFileSync(join(HERE, "captures.json"), JSON.stringify(captures, null, 2));
  writeFileSync(NOTE_PATH, buildNote({ startedAt, failures }));

  console.log(`\nCaptured ${captures.length} screenshots across ${VIEWPORTS.length} viewports.`);
  console.log(`Wrote ${relative(ROOT, join(HERE, "captures.json"))} and ${relative(ROOT, NOTE_PATH)}`);
  if (failures.length > 0) {
    console.log(`\n${failures.length} failure(s):`);
    for (const failure of failures) console.log(" - " + failure);
    process.exitCode = 1;
  }
  process.exit(failures.length > 0 ? 1 : 0);
}

await main();
