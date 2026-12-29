---
sidebar_position: 3
---

# Metode Pembayaran

Halaman **Metode** (`/method`, admin) mengelola daftar metode pembayaran yang muncul di layar Toko, Stok, dan Transaksi manual.

![Metode Pembayaran](/img/screens/method.png)

## Jenis Metode

Metode dikelompokkan berdasarkan jenis:

| Jenis | Contoh |
| --- | --- |
| **Tunai** (`cash`) | Uang fisik |
| **QRIS** (`qris`) | Pembayaran kode QR |
| **Transfer** (`transfer`) | Transfer bank |
| **Debit** (`debit`) | Kartu debit |

Aplikasi menyemai metode bawaan (Tunai, QRIS, Transfer Bank, Debit) yang dapat diganti nama. Setiap jenis dapat memiliki satu metode **default** yang terpilih otomatis di layar pembayaran.

## Menambah & Mengubah

- Klik **Tambah** untuk membuat metode baru: isi **Nama**, pilih **Jenis**, simpan.
- Tab jenis menyaring daftar metode.
- Klik metode untuk mengganti nama atau menjadikannya default.
- **Hapus** melakukan soft delete; transaksi lama tetap menyimpan snapshot metode lewat `record_methods`.

## Sinkronisasi

Metode termasuk grup `method` pada sinkronisasi v2.
