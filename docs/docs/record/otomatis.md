---
sidebar_position: 2
---

# Pencarian & Filter Riwayat

## Pencarian Cepat (dalam hari)

Kolom **Cari barang atau tambahan...** di header Riwayat menyaring daftar transaksi hari yang sedang dibuka berdasarkan nama barang/listing, biaya tambahan, pelanggan, dan catatan. Pencarian berjalan dengan debounce dan memakai indeks di memori untuk hari tersebut.

## Filter

Tombol **Filter** membuka pilihan penyaringan daftar:

- **Kategori pembayaran** — metode yang digunakan (Tunai, QRIS, Transfer, Debit, dll.).
- **Pelanggan** — nama atau nomor telepon.
- **Mode** — masuk/keluar.
- Status kredit/lunas dan rentang lain sesuai konteks halaman.

## Pencarian Komprehensif

Tombol kaca pembesar (atau `#/records/search`) membuka pencarian lintas seluruh riwayat, bukan hanya hari ini.

![Pencarian komprehensif](/img/screens/records-search.png)

- **Kata kunci** — nama barang, biaya tambahan, nama pelanggan, nomor telepon, catatan, nomor transaksi.
- **Rentang tanggal** — dari/sampai.
- **Mode** — semua, masuk, atau keluar.
- Hasil dapat dimuat bertahap dan diklik untuk membuka detail transaksi.

## Urutan & Tampilan

- Di daftar harian, klik baris untuk memilih transaksi; di desktop detail tampil di pane kanan.
- Di phone, gunakan pemilih tanggal untuk berpindah hari dan gulir untuk memuat daftar lebih panjang.
