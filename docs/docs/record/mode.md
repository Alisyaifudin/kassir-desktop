---
sidebar_position: 1
---

# Riwayat & Detail Transaksi

Halaman **Riwayat** (`/records`) menampilkan transaksi yang sudah tercatat, per hari. Di desktop layoutnya split-pane: daftar transaksi di kiri, pratinjau ledger transaksi terpilih di kanan. Di phone daftar tampil penuh dan detail dibuka sebagai layer tersendiri.

![Riwayat — daftar transaksi](/img/screens/records.png)

## Daftar Transaksi

Header menyediakan:

- **Mode** — tab **Masuk** (penjualan) dan **Keluar** (pembelian), masing-masing dengan totalnya.
- **Filter** — rentang tanggal/jenis metode pembayaran, pelanggan, dan status.
- **Pencarian** — cari nama barang atau biaya tambahan di daftar hari itu.
- **Navigasi hari** — panah sebelumnya/berikutnya dan kalender pemilih hari.
- **Pencarian komprehensif** — tombol kaca pembesar untuk membuka `/records/search`.

Setiap baris menampilkan waktu, kasir, metode, total, dan status; transaksi kredit ditandai **Kredit**.

## Detail Transaksi

Membuka transaksi menampilkan dua tab: **Detail** dan **Resi**.

![Detail transaksi](/img/screens/record-detail.png)

Tab **Detail** memuat:

- **Identitas** — mode, status lunas/kredit, nomor transaksi (ULID), kasir, waktu dibuat/dibayar/tempo, dan nomor meja bila ada.
- **Daftar barang** — nama, qty, satuan, harga, modal (untuk admin), diskon di bawah baris, dan subtotal.
- **Biaya tambahan** — baris biaya/potongan beserta efeknya.
- **Ringkasan** — subtotal, pembulatan, total, pembayaran per metode, dan kembalian.
- **Pihak & catatan** — pelanggan atau supplier dan catatan transaksi.

### Aksi & Koreksi

| Aksi | Peran | Keterangan |
| --- | --- | --- |
| **Edit** | semua | Mengubah catatan; admin juga dapat mengubah mode (membuat catatan baru dengan isi sama lalu menghapus yang lama) atau menandai pembelian sebagai kredit. |
| **Ubah pembayaran** | semua | Dari ikon pensil di band uang; mengubah rincian metode dan jumlah bayar. |
| **Ubah tanggal** | admin | Memindahkan tanggal bayar/tempo transaksi. |
| **Bayar Kredit** | admin | Mencatat pelunasan utang; transaksi keluar dari daftar utang setelah lunas. |
| **Jadikan Transaksi** | semua | Menyalin barang transaksi ke keranjang baru untuk diulang. Nonaktif bila transaksi tidak punya barang. |
| **Hapus** | admin | Menghapus catatan (dengan konfirmasi); pergerakan stok terkait ikut ditombstone. |

### Resi

Tab **Resi** mereproduksi keluaran printer pada lembar selebar 400px: identitas toko, nomor, kasir, daftar barang dan diskon, biaya tambahan, ringkasan pembayaran, status kredit, kontak sosial, dan footer. Tombol **Cetak** mengirim struk ke printer yang dipilih di Pengaturan.

![Resi transaksi](/img/screens/record-receipt.png)

## Tampilan Phone

Di phone, daftar riwayat memakai kartu dan pemilih tanggal bottom sheet; detail transaksi menampilkan section yang sama dengan bilah aksi bawah, dan sheet terpisah untuk aksi seperti Ubah pembayaran, Ubah mode, Bayar Kredit, dan Hapus.

| Riwayat phone | Detail phone |
| --- | --- |
| ![Riwayat phone](/img/screens/phone-records.png) | ![Detail phone](/img/screens/phone-record-detail.png) |
