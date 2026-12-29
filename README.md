# Kassir

Aplikasi desktop **Point of Sale (POS)** untuk toko kecil: mencatat penjualan dan pembelian, menjaga stok dan harga modal tetap benar, melacak utang pelanggan, mencatat uang kantong, membuat laporan keuangan, dan mencetak struk thermal — semua bekerja **offline-first** di satu mesin, dengan sinkronisasi opsional ke server.

Dibangun dengan **Tauri v2** (Rust) + **React 19** + **TypeScript** + **SQLite**.

![Beranda Kassir](docs/static/img/screens/home.png)

## Fitur

### Toko (POS) & Stok (Restock)

- **Toko** (`/pos`) untuk penjualan: keranjang multi-tab, pencarian produk/kombo (nama, kode, alias), diskon per baris (nominal, persen, per-pcs), biaya tambahan (nominal/persen, termasuk opsi *dual* yang membukukan biaya sebagai pengeluaran kedua), pembulatan, pembayaran split multi-metode, kredit/utang, parkir keranjang, dan catatan.
- **Stok** (`/restock`) memakai alur yang sama untuk pembelian: harga modal per satuan, supplier, biaya tambahan, dan pembayaran tunai/kredit.
- **Transaksi manual** (`/transaction`) untuk mencatat transaksi arbitrer tanpa katalog (biaya sewa, penyesuaian, dll.).
- **Struk thermal** dirender di Rust (`printpdf`) dan dikirim ke printer Windows; lebar kertas 58/80 mm dapat diatur.

| Toko | Stok (Restock) |
| --- | --- |
| ![Toko](docs/static/img/screens/pos.png) | ![Stok](docs/static/img/screens/restock.png) |

### Produk, Kategori, Biaya Lainnya, Kombo

- **Produk** (`/products`): katalog dengan beberapa *listing* per produk (retail/grosir, satuan, kode barcode), lot stok dengan modal per pcs, riwayat pergerakan stok (event-sourced), properti, nama alternatif, kategori, gambar, dan halaman **Performa** per produk.
- **Kategori** (`/categories`) untuk mengelompokkan produk.
- **Biaya Lainnya** (`/extras`) menyimpan preset biaya/potongan: nominal atau persen, dan flag *dual*.
- **Kombo** (`/combos`) menyimpan paket listing + diskon per komponen + preset biaya; dapat dicari dari Toko maupun Stok.

| Produk | Detail produk |
| --- | --- |
| ![Produk](docs/static/img/screens/products.png) | ![Detail produk](docs/static/img/screens/product-detail-info.png) |

### Riwayat, Resi & Utang

- **Riwayat** (`/records`): daftar transaksi per hari dalam split pane, filter metode/pelanggan/mode, pencarian cepat, dan pencarian komprehensif (`/records/search`).
- **Detail transaksi**: ledger lengkap (baris, diskon, biaya, pembayaran split, pelanggan/supplier, catatan, kasir), tab **Resi** yang mereproduksi keluaran printer, serta aksi koreksi bercatatan: sunting catatan, ubah pembayaran/tanggal (admin), ubah mode (admin), tandai/bayar kredit, salin menjadi keranjang baru (*Jadikan Transaksi*), dan hapus (admin).
- **Utang** (`/debt`) merangkum semua catatan kredit yang belum lunas.

### Laporan Keuangan

- **Laporan** (`/report`, admin): klasifikasi setiap baris transaksi ke kategori akuntansi, mulai laporan harian dengan satu klik (*Buat laporan*), lihat laporan periode Hari/Minggu/Bulan/Kuartal/Tahun, peringatan baris yang berubah setelah diklasifikasi, serta unduh **PDF** dan **JSON**.
- **Kategori Laporan** (`/report/categories`): tujuh kategori bawaan (Beli, Jual, Diskon, PPN, Admin, Ongkir, Abaikan) ditambah kategori toko dapat diganti nama dan diurutkan.

| Laporan — klasifikasi | Laporan — viewer periode |
| --- | --- |
| ![Laporan](docs/static/img/screens/report-classifier.png) | ![Viewer laporan](docs/static/img/screens/report-viewer.png) |

### Analisis

Enam pertanyaan atas satu rentang waktu yang sama (`/analytics`):

- **Arus kas** — omzet, pengeluaran, dan selisihnya per periode.
- **Laba** — laba kotor dari modal tersimpan, dengan penaksiran untuk baris tanpa modal tepercaya.
- **Produk** — performa tiap produk, dapat diperluas ke baris transaksinya.
- **Waktu** — histogram jam sibuk dan hari tersibuk, dengan jendela jam yang dapat diatur.
- **Pembayaran** — komposisi metode pembayaran, bagian lunas vs kredit, dan utang berjalan.
- **Jaringan** (`/network`) — pasangan produk yang sering dibeli bersama, dibangun dari snapshot lokal.

Preset 7/30/90 hari, Bulan, Tahun, atau rentang tanggal kustom; interval Hari/Minggu/Bulan.

### Uang

- **Uang** (`/money`, admin): kantong *absolut* dan *change* (nilai dihitung dari selisih kantong lain), kartu dapat diurutkan dengan drag, riwayat catatan per kantong dengan saldo berjalan, tambah/edit/hapus catatan, dan pengaturan kantong.

### Data Master

- **Kasir** (`/cashier`): akun dengan peran **Admin** atau **Kasir** (`user`).
- **Pelanggan** (`/customer`), **Metode Pembayaran** (`/method`), **Kontak Media Sosial** (`/social`).

### Pengaturan & Audit

- **Profil** — nama dan kata sandi.
- **Toko** — identitas struk (nama, alamat, header, footer, tampilkan nama kasir).
- **Data** — cadangkan seluruh instalasi ke `.zip`, ekspor/impor produk dan riwayat dalam format JSON.
- **Gambar** — optimasi WebP, perbaikan duplikat, dan pemeriksaan integritas berkas gambar.
- **Sinkronisasi** — alamat server, token di OS keyring, sinkronisasi manual, dan **Sinkronisasi Langsung** (WebSocket).
- **Printer** — pilih printer, lebar struk, tes cetak.
- **Aktivitas** — audit trail lokal (siapa melakukan apa, perubahan sebelum/sesudah, arsip ke file `.sqlite`).
- **Tampilan** — tema terang/gelap dan perbesaran antarmuka; dua mode ukuran layout (desktop dan phone).

## Sinkronisasi v2

Sinkronisasi bersifat **manual secara default** (tombol di Pengaturan → Sinkronisasi) dan opsional **langsung** lewat WebSocket. Kontrak lengkap ada di [`SYNC-V2.md`](SYNC-V2.md) dan [`docs/SYNC-V2-ONE-PRODUCT.md`](docs/SYNC-V2-ONE-PRODUCT.md).

- Sepuluh grup independen: `money`, `customer`, `supplier`, `method`, `social`, `extra`, `product`, `combo`, `record`, `report` — masing-masing punya bookmark `seq` sendiri.
- Setiap grup menjalankan satu putaran: **unduh** (pull NDJSON per halaman) → **simpan** (satu transaksi SQLite) → **unggah** (push baris kotor `*_sync_at IS NULL`) → **unduh lagi**.
- Merge mengikuti aturan per jenis data: LWW biasa, `money` append/edit/soft-delete dengan nilai imutabel, `product_event` append-only, agregat `record`/`combo` diganti utuh.
- Transport ada di Rust (`src-tauri/src/sync*.rs`), bukan di webview; token disimpan lewat vault OS keyring; gambar produk dan sampul kombo dikirim lewat kanal blob.
- Detail produk juga punya sinkronisasi satu produk (*Sinkronkan produk*, admin).

## Teknologi

| Lapisan | Pilihan |
| --- | --- |
| Shell desktop | Tauri v2 (Rust) |
| UI | React 19, TypeScript, Tailwind CSS 4, Radix UI / shadcn-style, lucide-react, Motion |
| Logika | Effect-TS 3 (service, layer, stream) |
| State | XState Store + SubscriptionRef per service |
| Database | SQLite via `tauri-plugin-sql`; migrasi SQL berurutan di `src-tauri/src/database/` |
| Form & validasi | TanStack Form, Zod |
| Router | React Router v7 (hash router) |
| Grafik | Recharts, canvas graph kustom |
| Cetak | `printpdf` + `winprint` (Windows) |
| Sync | Rust HTTP/WebSocket + NDJSON `Channel` |

## Menjalankan

### Prasyarat

- [Bun](https://bun.sh/) dan Node.js (untuk tooling tertentu)
- [Rust toolchain](https://rustup.rs/) (mengikuti `rust-toolchain.toml`)
- Dependensi Tauri v2 untuk sistem operasi Anda (lihat dokumentasi Tauri)
- Windows untuk build rilis/cetak printer; pengembangan UI dapat berjalan di Linux/macOS

### Perintah

```bash
bun install                # pasang dependensi

bun run tauri:dev          # jalankan aplikasi desktop (mode dev + MCP bridge)
bun run dev                # jalankan UI di Vite (http://127.0.0.1:1420)

bun run typecheck          # tsc --noEmit
bun run lint               # eslint .
bun test                   # unit & integration test
bun run test:e2e           # Playwright tier-0 (app asli + SQLite in-browser)

bun scripts/ci.ts --fast   # rustfmt + typecheck + lint
bun scripts/ci.ts          # + clippy, cargo test, bun test, vite build
bun scripts/ci.ts --full   # + Playwright e2e
```

### Dokumentasi & screenshot

- Situs dokumentasi (Docusaurus) ada di [`docs/`](docs/):
  ```bash
  cd docs
  bun install
  bun run start
  ```
- Katalog screenshot UI lengkap (desktop 1440×900 & phone 390×844, plus harness reproduksi) ada di [`docs/ui-screenshots/`](docs/ui-screenshots/UI_SCREENSHOTS.md).

## Struktur Proyek

```text
src/
├── components/        # komponen UI bersama + primitif di components/ui
├── e2e/               # harness browser: sql.js, store localStorage, shim Tauri
├── hooks/             # hook React reusable
├── layouts/           # layout root/authenticated + top nav
├── lib/               # util, money, receipt, date, activity renderer, search
├── middleware/        # penjaga route
├── pages/             # halaman per domain (Pos, Restock, Produk, Riwayat, Laporan, ...)
├── phone/             # komponen & helper layout phone (max-width 29.999rem)
├── server/            # klien API
├── services/          # lapisan data Effect: db, auth, product, record, sync, report, ...
└── store/             # Tauri Store (preferensi perangkat)

src-tauri/
├── src/
│   ├── database/      # migrasi SQL berurutan (01-10 ... 61-70)
│   ├── auth.rs        # bcrypt password
│   ├── sync*.rs       # transport sync, merge transaksi, vault token, blob
│   ├── receipt/       # render struk PDF
│   ├── report/        # render PDF laporan
│   ├── printer.rs     # daftar printer & cetak
│   ├── backup.rs      # cadangan .zip
│   ├── export.rs      # ekspor data
│   └── image_opt.rs   # optimasi gambar
└── capabilities/      # izin Tauri

docs/
├── docs/              # konten dokumentasi (Docusaurus, Bahasa Indonesia)
├── ui-screenshots/    # katalog screenshot + capture.mjs + seed.mjs
└── static/img/        # gambar situs docs
```

## Peran & Hak Akses

| Peran | Akses |
| --- | --- |
| **Admin** | Semua halaman, termasuk Uang, Laporan, Kategori Laporan, data master (Kasir, Pelanggan, Metode, Kontak, Kategori, Kombo), Pengaturan lengkap, dan sinkronisasi. |
| **Kasir** (`user`) | Toko, Stok, Transaksi manual, Produk (baca), Biaya Lainnya, Riwayat, Analisis, Utang, serta Pengaturan → Profil dan tampilan. |

## Lisensi

[MIT](LICENSE) © Muhammad Ali Syaifudin
