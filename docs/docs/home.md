---
sidebar_position: 3
---

# Beranda

Halaman **Beranda** adalah workspace setelah login: siapa yang sedang masuk, tiga angka hari ini, transaksi di baliknya, saldo kantong (admin), dan menu ke seluruh layar.

![Beranda](/img/screens/home.png)

## Komponen

### Header
Menampilkan sapaan, hari ini (tanggal), dan aksi cepat.

### Tiga Kartu Ringkasan
- **Masuk hari ini** — total penjualan hari ini beserta jumlah transaksi dan perbandingan dengan kemarin.
- **Keluar hari ini** — total pembelian/pengeluaran hari ini.
- **Utang berjalan** — total catatan kredit yang belum lunas; kartu mengarah ke halaman **Utang**.

### Transaksi Hari Ini
Daftar transaksi hari ini (maksimal enam baris) dengan waktu, kasir, mode, dan total, serta status **Lunas**/**Kredit**. Tautan **Riwayat** membuka daftar lengkap.

### Uang (admin)
Kartu ringkasan saldo tiap kantong (maksimal lima); **Kelola** membuka halaman Uang. Kasir tidak melihat kartu ini.

### Menu
Grid tile ke semua layar, dikelompokkan secara visual lewat ikon dan warna; tile yang hanya untuk admin disembunyikan dari akun kasir. Setiap tile menampilkan nama, satu kalimat deskripsi, dan pintasan keyboard bila ada.

## Navigasi Cepat

| Pintasan | Halaman |
| --- | --- |
| `Alt+0` | Toko |
| `Alt+1` | Stok |
| `Alt+2` | Produk |
| `Alt+3` | Riwayat |
| `Alt+4` | Uang (admin) |
| `Alt+5` | Pengaturan |

Tekan dan tahan `Alt` untuk menampilkan label pintasan.

## Tampilan Phone

Pada layar sempit (`≤ 480px`), Beranda menampilkan sapaan dan tombol aksi, strip dua sel **Masuk/Keluar**, lalu **Menu** bertingkat di atas dock bawah **Beranda · Toko · Pengaturan**. Ledger dan kartu Uang tidak ditampilkan di phone; detailnya ada di halaman masing-masing.

![Beranda phone](/img/screens/phone-home.png)
