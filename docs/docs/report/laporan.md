---
sidebar_position: 1
---

# Laporan Keuangan

Halaman **Laporan** (`/report`) hanya untuk **admin**. Halaman ini mengubah setiap baris transaksi menjadi laporan keuangan yang bisa dibaca, dicetak, dan diunduh: klasifikasi berapa nilai penjualan, pembelian, diskon, PPN, ongkir, dan kategori toko lainnya.

![Laporan — state awal](/img/screens/report.png)

## Dua Tampilan

Header memiliki dua tab:

- **Klasifikasi** — antrean kerja harian: daftar transaksi hari itu di rail kiri dan panel klasifikasi di kanan.
- **Laporan** — viewer laporan untuk periode yang dipilih (Hari, Minggu, Bulan, Kuartal, Tahun) dengan tombol unduh PDF/JSON.

Stepper tanggal di header mengikuti periode yang dipilih (hari/minggu/bulan). Tombol **Kategori** menuju pengelolaan kategori laporan.

## Membuat Laporan

1. Buka hari yang diinginkan dengan stepper/ kalender.
2. Jika laporan hari itu belum ada, panel kanan menampilkan **Belum ada laporan** dan tombol **Buat laporan**. Satu klik menyemai klasifikasi bawaan untuk semua baris (barang penjualan → *Jual*, barang pembelian → *Beli*, biaya yang dikenal → kategori tersimpan).
3. Klik rekaman di rail kiri untuk memeriksa baris-barisnya. Counter di header menunjukkan berapa baris yang belum jelas; bila baris transaksi berubah setelah diklasifikasi, counter menandai baris **berubah** agar diperiksa ulang.
4. Setelah semua baris jelas, tab **Laporan** menampilkan laporan periode yang dapat diunduh PDF atau JSON. Untuk periode Minggu/Bulan/Kuartal/Tahun, tombol **Buat laporan …an** menutup periode.

![Laporan — klasifikasi](/img/screens/report-classifier.png)

## Klasifikasi Baris

Setiap baris menampilkan nama, nilai, dan sel **Kategori**:

- Baris barang penjualan default ke **Jual**; barang pembelian default ke **Beli**.
- Biaya tambahan yang tidak dikenal perlu dipilih manual; kategori yang sama untuk nama biaya yang sama akan disarankan di hari berikutnya.
- Baris dapat ditandai **Abaikan** (mis. biaya titipan yang diteruskan) sehingga tidak dihitung di laporan.
- Navigasi **Rek. x/y** dan tombol sebelumnya/berikutnya memindahkan antar rekaman tanpa kembali ke daftar.
- Baris dengan nilai *dual* menghasilkan transaksi kembar tanpa barang; baris tersebut dapat diabaikan atau diklasifikasikan sesuai kebijakan toko.

## Viewer Laporan

![Laporan — viewer periode](/img/screens/report-viewer.png)

Viewer menampilkan:

- **Total** per kategori dan ringkasan periode.
- **Rincian harian** untuk periode lebih dari satu hari.
- Tombol **PDF** (A4, dirender di Rust `report_pdf`) dan **JSON**.
- Peringatan baris belum diklasifikasi/berubah dengan tautan **Lihat yang belum**.
- Tab periode **Hari · Minggu · Bulan · Kuartal · Tahun**.

Laporan tidak menyimpan total yang sudah dihitung — isi laporan selalu dihitung ulang dari transaksi dan klasifikasi saat dibuka, sehingga koreksi transaksi langsung tercermin. Yang disimpan hanya catatan bahwa periode sudah dibuat/ditutup.

Lihat juga [Kategori Laporan](./kategori.md).
