---
sidebar_position: 1
---

# Pertama Kali

Saat pertama kali membuka aplikasi (belum ada akun kasir), Anda akan melihat halaman **Selamat datang di Kassir** untuk membuat akun admin pertama.

![Form akun admin pertama](/img/screens/first-run.png)

## Membuat Akun Admin

Isi:

1. **Nama** — nama yang tampil di aplikasi dan struk.
2. **Kata sandi** — kata sandi untuk login.
3. **Ulangi kata sandi** — harus sama dengan kata sandi.

Klik **Buat Akun**. Aplikasi akan:

- Menyimpan akun admin ke database lokal;
- Meng-hash kata sandi dengan bcrypt (dijalankan di Rust backend);
- Membuat sesi login dan membuka halaman **Pengaturan** untuk melengkapi identitas toko.

:::info
Kata sandi disimpan dalam bentuk hash bcrypt, bukan teks biasa. Tidak ada yang bisa melihat kata sandi Anda, termasuk pembuat aplikasi.
:::

## Setelah Setup

Akun admin pertama tidak bisa dihapus. Kasir lain dapat ditambahkan dari halaman **Kasir** (lihat [Buat Kasir Baru](./new.md)). Pada kunjungan berikutnya, halaman **Login** yang muncul; jika sesi tersimpan masih valid, aplikasi langsung membuka Beranda.
