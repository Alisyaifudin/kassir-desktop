---
sidebar_position: 2
---

# Kategori Laporan

Halaman **Kategori Laporan** (`/report/categories`, admin) mengatur arti setiap baris di laporan keuangan dan urutannya di PDF.

![Kategori laporan](/img/screens/report-categories.png)

## Kategori Bawaan

Tujuh kategori bawaan memiliki makna tetap untuk laporan dan tidak dapat dihapus, tetapi dapat diganti nama dan diurutkan:

| Kategori | Arti |
| --- | --- |
| **Beli** | Pembelian barang/persediaan. |
| **Jual** | Penjualan barang. |
| **Diskon** | Diskon/potongan pada baris yang diketik manual. |
| **PPN** | Pajak pertambahan nilai. |
| **Admin** | Biaya administrasi. |
| **Ongkir** | Ongkos kirim. |
| **Abaikan** | Baris yang dikeluarkan dari perhitungan laporan. |

## Mengelola

- **Tambah** — buat kategori toko sendiri (mis. "Tips", "Sewa"). Klik **Tambah** dan isi nama.
- **Ganti nama** — klik nama kategori, ubah, lalu simpan.
- **Urutkan** — tombol naik/turun memindahkan urutan; urutan inilah yang dipakai PDF.
- **Hapus** — hanya kategori non-bawaan yang tidak dipakai laporan lama yang dapat dihapus (soft delete).

Perubahan kategori langsung memengaruhi klasifikasi yang memakainya; laporan dihitung ulang saat dibuka.
