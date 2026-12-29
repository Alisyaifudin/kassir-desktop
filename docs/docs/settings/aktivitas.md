---
sidebar_position: 3
---

# Aktivitas

Halaman **Aktivitas** (`/setting/activity`, admin) adalah audit trail lokal: mencatat siapa melakukan apa, terhadap entitas apa, kapan, dari perangkat mana, beserta perubahan sebelum/sesudah. Ini bukan log aplikasi dan bukan jurnal stok; aktivitas tidak disinkronkan dan tidak ikut terhapus oleh reset sinkronisasi.

![Aktivitas](/img/screens/setting-activity.png)

## Isi Halaman

- **FilterBar** (desktop): pencarian teks bebas (nama, entitas, aksi, detail), preset rentang tanggal (Hari ini, 7 hari, 30 hari, dll.), **Dari**/**Sampai**, multi-pilih **Pelaku** (termasuk Sistem/Sinkronisasi), multi-pilih **Grup aksi**, **Hasil** (Berhasil/Gagal), **Sumber** (Aplikasi/Sistem/Sinkronisasi), dan **Reset**.
- **Tabel Riwayat Aktivitas** (desktop): kolom Waktu, Pelaku, Aktivitas, Entitas, dan tombol perluas. Baris yang merupakan rangkaian kejadian sama dalam 2 detik digabung (*N perubahan*). Klik baris untuk membuka detail: tabel Kolom/Sebelum/Sesudah, ringkasan payload, metadata (ID, entitas, pelaku, sumber & hasil), dan **Data mentah** JSON.
- **Shell** (phone): pencarian + tombol **Filter** (bottom sheet), preset tanggal, kartu linimasa per hari yang dapat diperluas, dan **Muat lebih banyak**.
- **Arsip**: tombol **Arsipkan…** memindahkan aktivitas sampai tanggal tertentu ke file `.sqlite` terpisah lalu menghapusnya dari tabel aktif; daftar arsip menyimpan rentang, jumlah baris, ukuran, dan lokasi file. Aktivitas arsip tidak hilang permanen.

![Aktivitas — detail diperluas](/img/screens/setting-activity-expanded.png)

## Yang Dicatat

Kelompok aksi: **Masuk & Keluar**, **Transaksi**, **Produk**, **Kategori & Paket**, **Kasir**, **Pelanggan**, **Supplier**, **Metode Pembayaran**, **Biaya Tambahan**, **Kontak Sosial**, **Uang**, **Pengaturan**, **Data**, **Sinkronisasi**, dan **Arsip**. Contoh:

- `record.sale`, `record.purchase`, `record.note_update`, `record.credit_settle`, `record.delete`
- `product.create`, `product.stock_receive`, `product.publish`
- `money_entry.create`, `cashier.create`, `setting.shop_update`, `data.backup`, `sync.run`
- `auth.login`, `auth.login_failed` (outcome `failed`)

Detail menyimpan diff before/after untuk edit dan payload untuk create/delete. Kata sandi, hash, dan token **tidak pernah** dicatat.

## Catatan Teknis

- Tabel `activity` append-only dengan indeks `(activity_at, activity_id)`; kolom `device_id` menyimpan asal perangkat.
- `activity_archive` menyimpan bukti tiap file arsip (rentang, jumlah baris, path, ukuran, SHA-256).
- Penulisan aktivitas mengikuti transaksi bisnisnya (dalam transaksi SQLite yang sama) atau best-effort untuk event seperti login gagal.
