---
sidebar_position: 1
---

# Pengaturan

Halaman **Pengaturan** (`/setting`) adalah daftar tujuan berisi semua konfigurasi aplikasi, dikelompokkan per bagian. Di desktop sidebar menampilkan grup; di phone tampil sebagai daftar bertingkat di atas dock bawah.

![Pengaturan — hub](/img/screens/setting.png)

## Bagian

| Bagian | Tujuan | Peran |
| --- | --- | --- |
| **Akun** | **Profil** — nama dan kata sandi | Admin & Kasir |
| **Toko** | **Toko** — identitas struk dan opsi kasir | Admin |
| **Sistem** | **Data** — cadangan, ekspor/impor | Admin |
| | **Gambar** — optimasi dan pemeriksaan gambar | Admin |
| | **Sinkronisasi** — server, manual, langsung | Admin |
| | **Printer** — printer, lebar struk, tes cetak | Admin |
| | **Aktivitas** — audit trail | Admin |
| **Tampilan** | Perbesaran antarmuka dan Mode gelap | Semua |

## Profil

- **Nama** — mengubah nama tampilan akun yang sedang login.
- **Kata Sandi** — formulir ganti kata sandi (kata sandi lama, baru, dan konfirmasi).

![Profil](/img/screens/setting-profile.png)

## Toko

Mengatur identitas yang tercetak di struk dan dipakai aplikasi:

- **Nama Toko** (owner), **Alamat**, **Deskripsi Atas** (header struk), **Deskripsi Bawah** (footer struk).
- **Tampilkan Nama Kasir** — checkbox yang langsung tersimpan; menentukan apakah nama kasir muncul di struk.

![Pengaturan Toko](/img/screens/setting-shop.png)

## Data

![Data](/img/screens/setting-data.png)

- **Cadangan** — **Simpan Cadangan** membuat satu file `.zip` berisi database, pengaturan aplikasi, dan seluruh foto. Token sinkronisasi **tidak** ikut; setelah memulihkan cadangan, isi ulang token di Sinkronisasi. Cadangan lama dari versi sebelumnya mungkin masih memuat token.
- **Unduh Data** — **Produk** mengekspor katalog ke file JSON; **Riwayat** mengekspor transaksi pada rentang tanggal terpilih ke JSON.
- **Unggah Data** — **Produk** dan **Riwayat** memvalidasi struktur file JSON terlebih dahulu, menampilkan ringkasan baris yang akan masuk/dilewati, lalu mengimpor dalam transaksi. File yang tidak sesuai skema ditolak sebelum menulis apa pun.

## Gambar

![Gambar](/img/screens/setting-image.png)

- **Gambar tersimpan** — statistik disk: ukuran, jumlah gambar, kandidat konversi WebP, duplikat, dan berkas tak terpakai.
- **Optimalkan** — **Jalankan Optimasi** mengubah PNG/JPEG menjadi WebP bila lebih kecil, mengecilkan sisi terpanjang ke 1600 px, dan menggabungkan gambar dengan isi sama. Dapat dibatalkan; gambar yang berubah ditandai untuk sinkronisasi ulang.
- **Periksa berkas** — **Periksa & Perbaiki** membaca ulang setiap gambar produk dan sampul combo, membandingkan isi dengan nama berkas (nama adalah kunci bersama sinkronisasi), dan menyimpan ulang berkas yang rusak/tidak cocok.

## Printer

![Printer](/img/screens/setting-printer.png)

- **Printer Terpilih** — daftar printer yang terpasang di sistem operasi.
- **Lebar Struk (mm)** — lebar kertas thermal (mis. 58 atau 80).
- **Tes Cetak** — mencetak struk percobaan.

## Tampilan

- **Perbesaran** — memperbesar/memperkecil seluruh antarmuka; pilihan disimpan per perangkat.
- **Mode gelap** — mengikuti sistem atau paksa terang/gelap. Tersedia di desktop dan phone.

Lihat juga [Sinkronisasi](./otomatis.md) dan [Aktivitas](./aktivitas.md).
