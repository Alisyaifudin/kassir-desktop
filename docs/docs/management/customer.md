---
sidebar_position: 2
---

# Pelanggan

Halaman **Pelanggan** (`/customer`, admin) menyimpan daftar pelanggan yang dapat dipilih pada transaksi.

![Pelanggan](/img/screens/customer.png)

## Daftar Pelanggan

Setiap pelanggan memiliki **Nama** dan **No. Hp**. Daftar dapat dicari (phone menyediakan kolom pencarian) dan diurutkan.

### Tambah & Edit

- Klik **Tambah Pelanggan**, isi Nama dan No. Hp, lalu **Tambahkan**.
- Klik baris pelanggan untuk mengubah nama/telepon.
- **Hapus** melakukan soft delete; riwayat transaksi lama tetap menyimpan nama dan telepon pelanggan sebagai snapshot.

## Penggunaan di Transaksi

Di layar Toko, buka **Opsi transaksi → Pelanggan** untuk menautkan pelanggan ke transaksi. Data pelanggan tercetak di struk dan tersimpan di riwayat. Transaksi kredit tanpa pelanggan tetap tercatat sebagai "Tanpa pelanggan" di halaman Utang.

## Sinkronisasi

Pelanggan termasuk grup `customer` pada sinkronisasi v2 (LWW berdasarkan `customer_updated_at`).
