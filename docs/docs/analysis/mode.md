---
sidebar_position: 1
---

# Analisis

Halaman **Analisis** (`/analytics`) menyajikan enam pertanyaan atas satu rentang waktu yang sama. Rail di kiri memilih halaman; header menyimpan preset rentang, rentang kustom, dan interval sehingga berpindah halaman tidak mengatur ulang periode.

![Analisis — Arus kas](/img/screens/analytics-cashflow.png)

## Enam Halaman

| Halaman | Path | Isi |
| --- | --- | --- |
| **Arus kas** | `/analytics` | Kartu omzet, pengeluaran, dan selisih; grafik masuk/keluar per bucket. |
| **Laba** | `/analytics/profit` | Laba kotor, rasio laba, omzet; grafik laba per periode; panel **Penaksiran laba**. |
| **Produk** | `/analytics/products` | Ringkasan omzet/laba, tabel per produk dengan pencarian, sort, paginasi, dan accordion baris transaksi; toggle Masuk/Keluar. |
| **Waktu** | `/analytics/time` | Jam tersibuk dan hari tersibuk; histogram per jam dengan slider jendela jam. |
| **Pembayaran** | `/analytics/payments` | Diterima, Lunas, Kredit, Utang berjalan; komposisi pie per metode dan daftar metode. |
| **Jaringan** | `/network` | Graf pasangan produk yang sering dibeli bersama; snapshot dapat dibangun dan disimpan/dibuka dari file. |

![Laba](/img/screens/analytics-profit.png)

![Produk](/img/screens/analytics-products.png)

## Penaksiran Laba

Baris transaksi lama kadang tidak menyimpan modal yang bisa dipercaya. Pada halaman **Laba** (dan **Produk**), baris seperti itu ditaksir memakai aturan yang ditampilkan terbuka di panel **Penaksiran laba**: persentase dari total baris, dibatasi nominal maksimum per baris. Jumlah baris yang ditaksir dan yang bermodal selalu disebut terpisah di kartu ringkasan — tidak ada angka yang diam-diam dicampur.

## Catatan Perhitungan

- Uang keluar/masuk mengikuti definisi scope analitik yang sama dengan Laporan Keuangan; transaksi penyesuaian tanpa barang tidak dihitung sebagai penjualan/pembelian barang.
- Laba dihitung dari harga jual dikurangi modal yang tersimpan di baris; diskon dan biaya tambahan memengaruhi omzet/total sesuai definisi transaksi.
- Waktu memakai jendela jam perangkat yang dapat diatur dan disimpan di preferensi.

Lihat juga [Interval & Rentang Waktu](./otomatis.md).
