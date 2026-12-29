---
sidebar_position: 3
---

# Buat Produk Baru

Formulir tambah produk membuka `/products/new` dengan bagian-bagian berikut:

![Tambah produk](/img/screens/product-new.png)

## Formulir Produk

1. **Informasi** — nama produk (wajib) dan catatan opsional.
2. **Listing** — minimal satu listing:
   - **Nama listing** — mengikuti nama produk secara default (dapat diubah; mis. "Kopi Susu Botol").
   - **Kode** — barcode; kosongkan untuk dibuat otomatis.
   - **Harga jual** — harga satuan.
   - **Satuan** — jumlah pcs per satuan (default 1).
   - **Jenis** — `retail` atau `grosir`.
3. **Stok** — stok awal dan modal/capital per pcs.
4. **Kategori** — pilih satu atau lebih kategori.
5. **Nama Alternatif** — alias untuk pencarian.
6. **Properti** — pasangan kunci/nilai.

Klik **Simpan**. Setelah tersimpan, Anda diarahkan ke halaman detail untuk menambahkan gambar atau mengubah listing.

## Tampilan Phone

Di phone, formulir memakai section full-width dan tombol bantuan **Info Listing** / **Info Stok** berupa bottom sheet. Tombol **Simpan** berada di footer sticky; validasi tampil di bawah field.

![Tambah produk phone](/img/screens/phone-product-new.png)
