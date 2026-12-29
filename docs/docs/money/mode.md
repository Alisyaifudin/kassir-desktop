---
sidebar_position: 1
---

# Uang

Halaman **Uang** (`/money`, khusus admin) mencatat saldo kantong-kantong uang toko. Setiap kantong punya riwayat catatan keuangan sendiri dan dapat diurutkan.

![Uang — kartu kantong](/img/screens/money.png)

## Kartu Kantong

Halaman utama menampilkan grid kartu kantong yang dapat diurutkan dengan drag:

- **Nama kantong** dan **jenisnya** (`Mutlak` atau `Perubahan`).
- **Saldo terakhir** dan waktu catatan terakhir.
- Drag handle untuk mengubah urutan (urutan disimpan ke database dan ikut disinkronkan).
- Tombol **Tambah kantong baru** membuka dialog nama dan jenis kantong.

## Dua Jenis Kantong

| Jenis | Perilaku |
| --- | --- |
| **Mutlak** (`absolute`) | Setiap catatan menyimpan saldo apa adanya seperti yang diketik. Cocok untuk kas fisik, rekening bank, atau saldo yang dihitung ulang. |
| **Perubahan** (`change`) | Catatan menyimpan **selisih** yang ditambahkan ke saldo sebelumnya (running balance). Cocok untuk kas kecil yang bergerak naik-turun. Tabel menampilkan kolom **Selisih**. |

Jenis catatan dapat dipilih saat menambah catatan; jenis kantong mengikuti catatan terakhir.

## Riwayat Kantong

Klik kartu kantong untuk membuka riwayatnya (`/money/:id`):

![Riwayat kantong](/img/screens/money-history.png)

- Header menampilkan nama kantong (dapat diubah), pemilih rentang tanggal, dan tombol **Pengaturan kantong** (ubah jenis/nama, hapus kantong).
- Tabel memuat **No · Hari · Tanggal · Waktu · Nilai · Catatan · Aksi** (plus **Selisih** untuk kantong *change*). Catatan panjang dapat diperluas dengan chevron.
- Hanya catatan terbaru yang dapat dihapus (menghapus dari tengah akan mengubah saldo semua catatan di atasnya).
- **Tambah catatan baru** membuka dialog Nilai, Jenis catatan (Perubahan/Mutlak), dan Catatan.
- **Unduh** mengekspor seluruh catatan kantong ke file JSON (`timestamp`, `value`, `note`).
- Phone menampilkan kartu catatan dengan ringkasan Saldo/Masuk/Keluar dan sheet urutkan.

## Sinkronisasi

Kantong dan catatan uang termasuk grup `money` pada sinkronisasi v2: `pocket` disinkronkan sebelum `money`, catatan uang bersifat append/edit/soft-delete dengan nilai yang tidak dapat ditulis ulang setelah tercatat.
