---
sidebar_position: 1
---

# Toko (POS)

Halaman **Toko** (`/pos`) adalah antarmuka utama Point of Sale untuk membuat transaksi penjualan. Setiap **tab** adalah satu keranjang independen yang tersimpan di database, sehingga beberapa transaksi bisa disusun bersamaan dan tetap aman saat aplikasi ditutup.

![Toko — keranjang kosong](/img/screens/pos.png)

## Layout Desktop

Halaman terbagi dua panel:

### Panel Kiri: Barang
- **Pencarian** — cari barang berdasarkan nama, kode/barcode, alias produk, atau nama komponen kombo; hasil mencakup produk dan **Kombo**.
- **Kartu katalog** — produk/listing dengan nama, kode, harga, stok, dan gambar.
- **Biaya Lainnya (Tambahan)** — preset biaya atau potongan (nominal/persen) yang dapat ditambahkan ke transaksi.
- Tombol **Manual** untuk menambahkan baris barang bebas yang tidak ada di katalog.

### Panel Kanan & Strip Bawah
- **Tab transaksi** — `F12` atau tombol `+` membuat tab baru; tab dapat diparkir dan dibuka kembali (*Transaksi tersimpan*).
- **Baris keranjang** — qty, harga, diskon per baris, dan subtotal; baris dapat diubah, diurutkan, atau dihapus.
- **Opsi transaksi** (tombol ikon di strip bawah) — **Waktu pembayaran** (termasuk tanggal mundur), **Pelanggan**, **Presisi** (jumlah desimal angka), **Catatan**, **Simpan keranjang**, dan **FlipMode** untuk memindahkan keranjang ini ke layar Stok sebagai pembelian.
- **Pembayaran** — metode yang dapat dipecah (split), jumlah bayar per metode, pembulatan, dan **Kembalian**.
- **Kredit** — catat transaksi sebagai utang pelanggan; bayar nanti dari halaman Riwayat atau Utang.
- **Bayar** — menyimpan transaksi secara atomik dan menampilkan dialog **Pembayaran berhasil** dengan opsi **Cetak struk**, **Lihat detail**, dan mulai transaksi berikutnya.

## Mode Transaksi

| Mode | Layar | Deskripsi |
| --- | --- | --- |
| **Masuk / Jual** (`incoming`) | Toko `/pos` | Penjualan; stok berkurang. |
| **Keluar / Beli** (`outcoming`) | Stok `/restock` | Pembelian/restock; stok bertambah dan modal tercatat. |

Kedua layar memakai mesin keranjang yang sama; perbedaannya adalah harga (jual vs modal), pihak lawan (pelanggan vs supplier), dan efek stok.

## Diskon & Biaya Tambahan

- **Diskon baris** — nominal (Rp), persen (%), atau per-pcs; dapat ditumpuk beberapa aturan pada satu baris.
- **Biaya tambahan** — nominal atau persen dari subtotal; nilai negatif berfungsi sebagai potongan. Preset bisa ditandai **Dual**: transaksi penjualan yang memuatnya otomatis mencatat transaksi pengeluaran kedua (tanpa barang) untuk biaya tersebut.
- **Pembulatan** — pembulatan total ke pecahan tertentu dan pembulatan kembalian.

## Menyelesaikan Transaksi

1. Isi barang, biaya tambahan, diskon, dan opsi bila perlu.
2. Pilih metode pembayaran dan isi jumlah yang diterima (boleh lebih dari satu metode).
3. Klik **Bayar**. Transaksi disimpan sebagai satu blok atomik (transaksi SQLite) — jika gagal di tengah, semua perubahan dibatalkan.
4. Dialog selesai menampilkan kembalian; cetak struk atau lihat detail transaksi.

## Cetak Struk

Struk dibuat di Rust (`printpdf`) memakai data toko dan kontak dari Pengaturan, lalu dikirim ke printer thermal Windows lewat `winprint`. Struk berisi header toko, nomor dan kasir, daftar barang beserta diskon, biaya tambahan, ringkasan pembayaran (bisa split), kembalian/status kredit, serta footer. Tab **Resi** di detail transaksi menampilkan reproduksi struk dengan lebar 400px.

## Tampilan Phone

Pada layar sempit, Toko memakai topbar, pemilih tab, navigasi tahap **Barang → Tambahan → Pembayaran**, baris Manual sejajar pencarian, dan bottom dock **Beranda · Toko · Pengaturan**. Baris keranjang membuka sheet **Ubah baris** (kuantitas, harga, kode, satuan, diskon, hapus). Pembayaran, info pembelian, dan daftar tab tampil sebagai bottom sheet.

| Toko phone | Pembayaran phone |
| --- | --- |
| ![Toko phone](/img/screens/phone-pos.png) | ![Pembayaran](/img/screens/phone-pos-payment.png) |

## Pintasan Keyboard

| Tombol | Fungsi |
| --- | --- |
| `F1` | Fokus ke pencarian barang (Toko) / tahap barang (Stok) |
| `F2` | Fokus ke pembayaran (Toko) / tahap tambahan (Stok) |
| `F3` | Buka tahap pembayaran (Stok) |
| `F12` | Buat tab transaksi baru |
| `Alt+0`–`Alt+5` | Pindah halaman utama |
