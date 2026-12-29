---
sidebar_position: 2
---

# Produk

Halaman **Produk** (`/products`) adalah katalog barang: produk, listing, harga, stok, dan riwayatnya. Tersedia dalam tampilan **grid** dan **tabel**, dengan pencarian, filter, sort, dan paginasi.

![Produk — katalog](/img/screens/products.png)

## Daftar Produk

Setiap kartu/baris menampilkan nama produk, listing utama, harga jual, modal, stok, dan label **Tidak terbit** bila produk ditarik dari penjualan. Toolbar menyediakan:

- **Filter** — jenis listing (retail/grosir), kategori, status terbit, ketersediaan stok, dan margin.
- **Urutkan** — nama, harga, stok, modal, terbaru.
- **Tampilan** — grid atau tabel.
- **Pencarian** — nama produk, listing, kode, alias; selalu tersedia di phone.
- **Tambah produk** — membuka formulir produk baru (tombol melayang di phone).

## Detail Produk

Klik produk untuk membuka halaman detail dengan tiga tab:

### Info
- **Informasi** — nama produk, catatan.
- **Listing** — satu produk dapat punya beberapa listing: nama, harga jual, unit/satuan, jenis (retail/grosir), kode barcode. Barcode boleh dikosongkan dan dibuat otomatis.
- **Stok** — daftar lot stok (nilai dan modal per pcs), tambah stok, sesuaikan stok, hapus lot, hitung ulang stok. Tombol bantuan menjelaskan aturan lot dan modal.
- **Kategori** — pilih kategori produk.
- **Nama Alternatif** — alias yang ikut dicari di Toko/Stok.
- **Properti** — pasangan kunci/nilai bebas (merek, kemasan, kadaluarsa, dll.).
- **Riwayat stok** (kolom kanan di desktop, tab di phone) — pergerakan masuk/keluar dengan filter dan waktu.

Admin juga melihat sakelar **Terbit** (publish) dan tombol **Sinkronkan produk** untuk sinkronisasi satu produk. Tombol **Hapus** meminta konfirmasi. Perubahan yang belum disimpan dapat diubah dengan **Urungkan**, dan form memberi peringatan bila keluar dengan perubahan tertunda.

### Gambar
Unggah gambar produk (drag-and-drop atau pemilih file), atur urutan, hapus, dan jadikan sampul. Gambar disimpan di `AppData/images/` dan disinkronkan sebagai blob.

### Performa
Ringkasan **Terjual / Omzet / Laba / Margin** untuk rentang tanggal dan interval Hari/Minggu/Bulan, dengan grafik kuantitas, omzet, laba, stok, dan listing.

| Detail — Info | Detail — Performa |
| --- | --- |
| ![Detail produk](/img/screens/product-detail-info.png) | ![Performa produk](/img/screens/product-detail-performance.png) |

### Tampilan Phone

Di phone, detail produk memakai topbar, tab **Info · Riwayat · Gambar · Performa**, form full-width, dan bilah aksi bawah **Urungkan · Ulangi · Hapus · Simpan**; produk untuk kasir tampil read-only.

![Produk phone](/img/screens/phone-products.png)
