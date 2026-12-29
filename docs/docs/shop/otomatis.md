---
sidebar_position: 2
---

# Pencarian Barang & Kombo

Pencarian di layar Toko dan Stok memakai satu baris yang sama untuk produk, listing, alias, kode, dan kombo.

## Cara Kerja

Ketika Anda mengetik, aplikasi mencari secara fuzzy dan mengurutkan hasil berdasarkan relevansi:

- **Nama listing** — kecocokan persis/awalan di peringkat atas.
- **Kode barcode** — hasil scan atau blok angka dicocokkan rapat; barcode yang diketik lengkap mencapai peringkat teratas.
- **Nama alternatif (alias) produk** — misalnya "Indomie Goreng" menemukan produk yang namanya berbeda.
- **Nama produk induk** dan **properti** — kecocokan lebih longgar.
- **Kombo** — dicari berdasarkan nama kombo dan nama komponennya; nama kombo persis mendapat peringkat tinggi sebelum fallback fuzzy ke listing.

Indeks dibangun ulang hanya saat nama/kode/alias/kategori berubah, bukan setiap kali stok atau transaksi berubah. Pencarian juga dibatasi debounce agar tetap ringan pada katalog besar.

## Tips

- Ketik sebagian nama produk, misalnya `"kopi"`.
- Scan barcode langsung; saat kode lengkap cocok, hasil teratas dapat dipilih dengan `Enter`.
- Cari nama komponen kombo (mis. `"roti"`) untuk menemukan kombo yang memuatnya; hasil kombo diberi badge **Kombo**.
- Tekan `F1` untuk fokus ke kolom pencarian di Toko/Stok.
- Bila barang tidak ada di katalog, klik **Manual** untuk menambahkan baris bebas.

## Biaya Tambahan

Di tahap Tambahan (atau kolom pencarian biaya di desktop), preset **Biaya Lainnya** dicari dengan tangga pencarian yang sama (nama persis, awalan, lalu fuzzy).
