---
sidebar_position: 2
---

# Sinkronisasi

Halaman **Sinkronisasi** (`/setting/sync`, admin) menghubungkan instalasi ke server cloud. Protokolnya adalah **sync v2** berbasis NDJSON; kontrak lengkap ada di `SYNC-V2.md` di root repo.

![Sinkronisasi](/img/screens/setting-sync.png)

## Tiga Panel

### 1. Server

- **Alamat server** — default `https://api.kassir.store/api`. Untuk server lokal: stack Docker/dev memakai `http://localhost:8787/api`; backend Bun langsung (`bun run dev`) memakai `http://127.0.0.1:8788` tanpa `/api`. Alamat `http://` non-lokal ditolak karena token adalah kredensial baca/tulis penuh.
- **Token** — disimpan di OS keyring melalui vault Rust (Windows Credential Manager, macOS Keychain, Linux Secret Service). Webview hanya menerima metadata ada/tidaknya token, bukan nilainya. Setelah disimpan, kolom token kosong/termasking: biarkan kosong untuk mempertahankan token, ketik baru untuk merotasi, **Hapus token** untuk menghapusnya.
- **Cek** — memanggil `/v2/health` ke alamat di kolom; bila kolom token diisi, token itu dipakai sekali tanpa disimpan. Hasil tampil langsung di bawah tombol.
- **Simpan** — menyimpan alamat dan token. Tombol **Sinkronisasi** dan **Sinkronisasi Ulang** baru aktif setelah keduanya tersimpan.
- Bila OS keyring tidak tersedia, default-nya token hanya disimpan di memori sesi dan halaman memberi peringatan. Opsi **Simpan token sebagai teks biasa (tidak aman)** mati secara default dan harus diaktifkan eksplisit untuk menulis `sync.token` ke `store.json`.
- Token lama/terblokir dapat dimigrasikan ke keyring saat tersedia; `store.json` dibersihkan setelah verifikasi tulis-baca.

### 2. Sinkronisasi

- **Sinkronisasi** — menjalankan satu putaran penuh untuk semua grup.
- **Sinkronisasi Ulang** — mengatur bookmark semua grup ke `0` dan menandai semua baris tersinkron sebagai kotor; baris yang sudah ada di server tidak dikirim ulang. Gunakan bila data lokal dan server tidak cocok, atau sekali setelah upgrade ke v2.
- **Batal** — menghentikan putaran yang sedang berjalan.
- Progress bar per grup mencakup seluruh siklus (`pull → merge → push → pull akhir`); log menampilkan tiap fase. Putaran berjalan sebagai tugas latar di service, sehingga tetap lanjut saat meninggalkan halaman; pil status di pojok kiri bawah mengikuti di semua layar.
- Ringkasan akhir menampilkan baris menunggu/terparkir dan yatim (orphan) bila ada.

### 3. Sinkronisasi Langsung

Saklar opsional yang menjaga koneksi WebSocket ke server. Saat aktif:

- Perubahan dari perangkat lain membangunkan perangkat ini untuk pull terarah.
- Edit lokal dikirim setelah debounce singkat.
- Status koneksi ditampilkan (Mati/Menghubungkan/Terhubung/Mencoba tersambung ulang/Token ditolak/Tidak didukung).
- Saat mati atau terputus, perubahan menunggu sinkronisasi manual atau catch-up saat tersambung kembali.

## Sepuluh Grup

Urutan kunjungan satu putaran:

| Grup | Label UI | Isi |
| --- | --- | --- |
| `money` | Kas & Uang | `pocket`, `money` |
| `customer` | Pelanggan | `customer` |
| `supplier` | Pemasok | `supplier` |
| `method` | Metode Pembayaran | `method` |
| `social` | Kontak Sosial | `social` |
| `extra` | Biaya Tambahan | `extra` |
| `product` | Produk & Stok | `product`, `category`, `product_category`, `product_name`, `property`, `listing`, `image`, `product_event` |
| `combo` | Paket Combo | agregat combo: header + `combo_listings`, `combo_discounts`, `combo_extras`; sampul sebagai blob |
| `record` | Riwayat Transaksi | agregat record: header + `record_listings`, `record_methods`, `record_extras`, `record_images`, `discounts` |
| `report` | Laporan Keuangan | `report_category`, `report_period`, `report_line` |

Grup `product` dan `combo` membawa blob gambar/sampul setelah barisnya. Grup yang tersinkron bersifat **independen** — masing-masing punya endpoint, kamus kolom, dan bookmark `seq` sendiri di tabel `sync_bookmark`.

## Satu Putaran untuk Setiap Grup

1. **Unduh (pull)** — `GET /v2/<group>/pull/:seq?limit=…`, baris NDJSON (`meta`, `row`/`ag`/`del`, `done`). Kegagalan transport/5xx di-retry dengan backoff; `400`/`410` memicu seed ulang (`410` dari `floor` server).
2. **Simpan (merge)** — halaman, baris uang terparkir, dan bookmark diterapkan dalam **satu transaksi SQLite** lewat command Rust `sync_merge`, sehingga crash mengulang halaman, bukan melewatinya.
3. **Unggah (push)** — baris/agregat dengan `*_sync_at IS NULL` dikirim per frame; ack `applied`/`noop` menandai `*_sync_at = seq`, `stale` membawa salinan pemenang server yang segera di-merge (kecuali baris berubah sejak dikirim).
4. **Unduh lagi** — mengambil perubahan yang ditulis perangkat lain selama push.

## Aturan Merge

- **LWW biasa** — `pocket`, `customer`, `supplier`, `method`, `social`, `extra`, dan delapan entitas katalog: `*_updated_at` lebih baru menang; seri mempertahankan salinan tersimpan.
- **`money`** — hanya insert, edit catatan, dan soft delete. `timestamp`, `money_value`, dan `pocket_id` **imutabel**: catatan yang sudah tercatat tidak bisa ditulis ulang. Baris uang yang kantongnya belum ada di perangkat **diparkir** dan dicoba lagi di halaman berikutnya.
- **`product_event`** — append-only: id baru diinsert, id lama `noop` apa pun payload-nya; koreksi adalah event baru.
- **`record` / `combo`** — LWW penuh atas seluruh agregat; header + himpunan anak diganti utuh. Diskon combo yang komponennya tidak ada di agregat dibuang; diskon record dipertahankan tetapi disembunyikan.
- Soft delete memakai `*_deleted_at`; anak hidup di bawah induk terhapus menjadi *orphan* (disembunyikan dan dihitung, tidak dihapus otomatis).

## Yang Tidak Disinkronkan

`cashiers`, `cashier_roles`, `stocks` (diturunkan dari jurnal event), tabel keranjang `tx_*`, tabel kosakata enum, **aktivitas** (audit lokal), dan pengetahuan lokal perangkat. Byte gambar produk dan sampul combo dikirim lewat kanal blob, bukan baris biasa.

## Sinkronisasi Satu Produk

Di halaman detail produk (admin) tersedia tombol **Sinkronkan produk**: push baris kotor produk itu, pull snapshot server untuk produk yang sama, lalu pindahkan byte gambarnya. Tidak menggeser bookmark grup dan tidak menyentuh produk lain. Kontrak: `docs/SYNC-V2-ONE-PRODUCT.md`.
