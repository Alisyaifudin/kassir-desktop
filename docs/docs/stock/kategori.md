---
sidebar_position: 4
---

# Kategori, Biaya Lainnya & Kombo

## Kategori Produk

Halaman **Kategori** (`/categories`) mengelompokkan produk. Admin dapat menambah, mengganti nama, menghapus, dan melihat jumlah produk per kategori. Kategori dipakai sebagai filter di halaman Produk dan ikut tercari di pencarian produk.

![Kategori](/img/screens/categories.png)

## Biaya Lainnya

Halaman **Biaya Lainnya** (`/extras`) menyimpan preset biaya atau potongan yang dapat dipakai di transaksi Toko, Stok, dan Kombo.

![Biaya Lainnya](/img/screens/extras.png)

Setiap preset memiliki:

- **Nama** — mis. Ongkir, Kemasan, Diskon Member.
- **Jenis** — `Angka` (nominal rupiah) atau `Persen` (%).
- **Nilai Awal** — nominal atau persentase.
- **Dual** — bila aktif, biaya ini menghasilkan transaksi pengeluaran kedua saat dipakai di penjualan (lihat `FLAGS.md` di root repo untuk aturan lengkapnya).

Perubahan preset berlaku untuk transaksi berikutnya; transaksi lama menyimpan snapshot nilainya sendiri. Preset yang sudah dipakai dapat dihapus (soft delete) tanpa mengubah riwayat.

![Edit biaya](/img/screens/extras-edit.png)

## Kombo

**Kombo** (`/combos`) adalah paket beberapa listing dengan diskon per baris dan preset biaya yang sering dipakai bersama. Halaman ini hanya untuk admin.

- Buat kombo: isi nama, tambahkan listing beserta kuantitas, atur diskon per baris (nominal/persen/per-pcs), pilih preset biaya, tambahkan sampul opsional, dan atur status aktif.
- Kombo aktif dicari dari Toko dan Stok; memilihnya menyalin listing sebagai baris biasa (dengan diskon komponennya) dan menyalin preset biaya ke transaksi.
- Menghapus atau menonaktifkan kombo tidak mengubah transaksi yang sudah tercatat.

Detail perilaku dan batas sinkronisasi ada di [Combo templates](../architecture/combos.md) dan [Manajemen → Combo](../management/combos.md).

| Daftar kombo | Edit kombo |
| --- | --- |
| ![Kombo](/img/screens/combos.png) | ![Edit kombo](/img/screens/combo-edit.png) |
