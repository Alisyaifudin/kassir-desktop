---
sidebar_position: 2
---

# Interval & Rentang Waktu

Semua halaman analisis memakai kontrol periode yang sama di header; pilihan periode ikut terbawa saat berpindah halaman lewat rail.

## Preset

- **Hari ini**
- **7 hari**
- **30 hari** (default)
- **90 hari**
- **Bulan ini**
- **Tahun ini**

## Rentang Kustom

Klik tombol rentang tanggal (teks berisi `–`) untuk membuka pemilih tanggal:

- Desktop: popover dengan dua kalender (awal/akhir).
- Phone: bottom sheet satu bulan dengan toggle **Dari**/**Sampai**, ringkasan rentang, dan tombol **Hari Ini**/**Selesai**.

Setelah memilih rentang manual, tidak ada tombol preset yang terlihat aktif; URL menyimpan `from` dan `to` sehingga tautan dapat dibagikan atau di-refresh.

## Interval (Lebar Bucket)

Halaman yang memiliki deret waktu (Arus kas, Laba, Produk, Waktu) menampilkan pilihan interval:

- **Hari**
- **Minggu**
- **Bulan**

Memilih preset **Tahun ini** otomatis memakai interval Bulan. Halaman **Waktu** berjalan per minggu (dengan tombol Minggu sebelumnya/berikutnya), sedangkan **Pembayaran** dan **Jaringan** tidak memerlukan interval.

## Halaman Waktu

![Analisis — Waktu](/img/screens/analytics-time.png)

Halaman **Waktu** menampilkan:

- Kartu jam tersibuk dan hari tersibuk.
- Histogram transaksi per jam; slider mengatur jendela jam yang ditampilkan (default 08.00–21.00) dan disimpan sebagai preferensi perangkat.
- Distribusi transaksi per hari dalam seminggu.
- Navigasi minggu sebelumnya/berikutnya.

## Jaringan Produk

![Analisis — Jaringan](/img/screens/analytics-network.png)

Halaman **Jaringan** (`/network`) membangun graf pasangan produk dari transaksi pada rentang yang dipilih:

- **Jenis transaksi** — Masuk/Keluar.
- **Ketebalan garis** — Jumlah bersama atau di atas peluang (*lift*).
- **Pasangan per produk** — batas tetangga yang ditampilkan.
- **Batas produk teratas** — 100–600 produk (default 300).
- Tombol **Bangun jaringan** membuat snapshot; snapshot dapat disimpan ke file dan dibuka kembali.

Karena perhitungan graf berjalan di Rust atas data lokal, snapshot pertama dapat memakan waktu sejenak pada katalog besar.
