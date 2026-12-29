---
sidebar_position: 2
---

# Instalasi

## Windows

### Persyaratan

- Windows 10 atau lebih baru
- Tidak ada dependensi tambahan (aplikasi standalone)

### Unduh

1. Buka halaman [GitHub Releases](https://github.com/Alisyaifudin/kassir-desktop/releases).
2. Pilih versi terbaru (paling atas).

![Halaman rilis GitHub](img/release-page.png)

3. Unduh file installer `.msi` (atau `.exe`) untuk arsitektur x64.

### Instalasi

1. Klik dua kali file installer yang sudah diunduh.
2. Jika Windows SmartScreen menampilkan peringatan:

   ![Peringatan SmartScreen](img/warn1.png)

   - Klik **More info**.
   - Klik **Run anyway**.

   ![Tombol Run anyway](img/warn2.png)

3. Ikuti wizard instalasi (klik **Next** hingga **Finish**).

   ![Wizard instalasi](img/install1.png)

4. Setelah selesai, aplikasi siap digunakan.

### Update Otomatis

Aplikasi mendukung update otomatis melalui Tauri updater. Saat ada versi baru, aplikasi mendeteksi dan memasang update secara pasif; restart aplikasi untuk memakai versi baru. Rilis dari push ke `master` dibuat sebagai **draft** dan perlu dipublikasikan dari halaman Releases.

### Lokasi Data

Semua data lokal disimpan di:

```text
%LOCALAPPDATA%/com.kassir.app/
```

Termasuk database SQLite `data.db` (katalog, transaksi, keranjang aktif `tx_*`, laporan, aktivitas), `store.json` (preferensi perangkat), gambar di `AppData/images/`, dan log aplikasi. Token sinkronisasi tidak ditulis ke `store.json` bila OS keyring tersedia.
