---
sidebar_position: 1
---

# Selayang Pandang

**Kassir** adalah aplikasi desktop Point of Sale (POS) untuk toko kecil: mencatat penjualan dan pembelian, menjaga stok dan harga modal, melacak utang pelanggan, mencatat uang kantong, membuat laporan keuangan, dan mencetak struk thermal. Aplikasi bekerja **offline-first** di satu mesin dengan database SQLite lokal, lalu dapat disinkronkan ke server secara manual atau langsung.

![Beranda Kassir](/img/screens/home.png)

## Fitur Utama

### Transaksi
- **Toko** (`/pos`) — penjualan: keranjang multi-tab, pencarian produk dan kombo, diskon per baris (nominal/persen/per-pcs), biaya tambahan (nominal/persen, opsi *dual*), pembulatan, pembayaran split multi-metode, kredit, parkir keranjang, dan catatan.
- **Stok** (`/restock`) — pembelian/restock dengan alur yang sama, harga modal per satuan, supplier, biaya tambahan, serta pembayaran tunai atau kredit.
- **Transaksi manual** (`/transaction`) — mencatat transaksi arbitrer tanpa katalog (biaya sewa, penyesuaian, dll.).
- **Cetak struk** — struk dirender di Rust lalu dikirim ke printer thermal Windows; lebar kertas 58/80 mm.

### Produk & Katalog
- **Produk** (`/products`) — beberapa listing per produk (retail/grosir, satuan, kode), lot stok dengan modal per pcs, riwayat pergerakan stok (event-sourced), properti, nama alternatif, kategori, gambar, dan halaman **Performa** per produk.
- **Kategori** (`/categories`) — pengelompokan produk.
- **Biaya Lainnya** (`/extras`) — preset biaya/potongan (nominal atau persen) termasuk flag *dual*.
- **Kombo** (`/combos`) — paket listing dengan diskon per komponen dan preset biaya; dapat dicari di Toko dan Stok.

### Riwayat, Resi & Utang
- **Riwayat** (`/records`) — daftar transaksi per hari, filter, pencarian cepat, dan pencarian komprehensif (`/records/search`).
- **Detail transaksi** — ledger lengkap, tab **Resi** yang mereproduksi keluaran printer, edit catatan, ubah pembayaran/tanggal/mode (admin), bayar kredit, salin menjadi keranjang baru (*Jadikan Transaksi*), dan hapus (admin).
- **Utang** (`/debt`) — ringkasan semua catatan kredit yang belum lunas.

### Laporan, Analisis & Uang
- **Laporan** (`/report`, admin) — klasifikasi baris transaksi ke kategori akuntansi, mulai laporan harian, lihat laporan periode Hari/Minggu/Bulan/Kuartal/Tahun, unduh PDF/JSON, dan kelola **Kategori Laporan**.
- **Analisis** (`/analytics`) — Arus kas, Laba, Produk, Waktu, Pembayaran, dan Jaringan produk, dengan preset 7/30/90 hari, Bulan, Tahun, atau rentang kustom.
- **Uang** (`/money`, admin) — kantong absolut dan *change*, riwayat catatan, saldo berjalan, dan pengurutan kartu.

### Pengaturan & Audit
- **Profil** — nama dan kata sandi.
- **Toko** — identitas struk dan opsi menampilkan nama kasir.
- **Data** — cadangan `.zip` seluruh instalasi, ekspor/impor produk dan riwayat.
- **Gambar** — optimasi WebP, penggabungan duplikat, dan pemeriksaan integritas berkas.
- **Sinkronisasi** — alamat server, token di OS keyring, sinkronisasi manual, dan **Sinkronisasi Langsung** (WebSocket).
- **Printer** — pilih printer, lebar struk, tes cetak.
- **Aktivitas** — audit trail lokal (pelaku, aksi, perubahan sebelum/sesudah, arsip `.sqlite`).
- **Tampilan** — mode gelap dan perbesaran; layout **desktop** dan **phone** (layar sempit) didukung.

## Peran

| Peran | Akses |
| --- | --- |
| **Admin** | Semua halaman dan pengaturan, termasuk Uang, Laporan, data master, serta sinkronisasi. |
| **Kasir** (`user`) | Toko, Stok, Transaksi manual, Produk (baca), Biaya Lainnya, Riwayat, Analisis, Utang, dan Pengaturan → Profil serta tampilan. |

## Teknologi

- **Frontend**: React 19, TypeScript, Tailwind CSS 4, Radix UI, Effect-TS 3, XState Store, TanStack Form/Table, React Router 7 (hash router)
- **Backend**: Tauri v2 (Rust), `tauri-plugin-sql` (SQLite), `printpdf`/`winprint`, `bcrypt`
- **Sinkronisasi**: protokol v2 berbasis NDJSON lewat transport Rust, dengan vault token OS keyring

Selanjutnya: [Instalasi](./install.md) atau [Arsitektur & Teknis](./architecture.md).
