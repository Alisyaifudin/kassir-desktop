---
sidebar_position: 1
---

# Stok & Restock

Menu **Stok** di Beranda membuka halaman `/restock`: layar pembelian (restock) dengan bentuk yang sama seperti Toko, tetapi menambah stok dan mencatat harga modal. Untuk mengelola katalog produk, lihat [Produk](./produk.md).

![Stok / Restock](/img/screens/restock.png)

## Tiga Tahap Pembelian

1. **Barang** — cari listing/kombo, klik untuk menambah baris pembelian, isi kuantitas dan harga modal. Tombol **Manual** menambah baris bebas.
2. **Tambahan** — preset **Biaya Lainnya** yang dibebankan pada seluruh pembelian (mis. ongkos kirim, kemasan).
3. **Pembayaran** — pilih **Supplier**, metode pembayaran (satu atau split), jumlah bayar, pembulatan, atau tandai **Kredit** untuk mencatat pembelian sebagai utang supplier.

Di desktop ketiga tahap tampil berurutan dengan tombol **Berikutnya**/**Sebelumnya** di strip bawah; di phone tahap yang sama tampil sebagai tab langkah. Di tahap pembayaran, tombol **Bayar** menyimpan pembelian dan menambah lot stok baru dengan modal per pcs.

## Lot Stok & Modal

Setiap pembelian membuat lot stok (`stocks`) dengan nilai dan modal per pcs. Penjualan mengurangi stok dari lot yang tersedia, dan riwayat pergerakan (`product_events`) mencatat penambahan/pengurangan beserta tautan ke transaksinya. Halaman detail produk menampilkan riwayat ini dan tombol **Hitung ulang stok** untuk merekonsiliasi saldo.

## Tampilan Phone

Di phone, Stok memakai tab tahap **Barang → Tambahan → Pembayaran**, sheet pencarian, dan konfirmasi **Catat sebagai utang?** saat transaksi ditandai kredit.

| Stok phone | Pembayaran phone |
| --- | --- |
| ![Stok phone](/img/screens/phone-restock.png) | ![Pembayaran pembelian](/img/screens/phone-restock-payment.png) |

## Pintasan Keyboard

| Tombol | Fungsi |
| --- | --- |
| `F1` | Fokus ke pencarian barang |
| `F2` | Fokus ke tahap Tambahan |
| `F3` | Buka tahap Pembayaran |
| `F12` | Buat tab pembelian baru |
