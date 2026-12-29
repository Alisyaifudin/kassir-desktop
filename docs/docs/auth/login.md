---
sidebar_position: 2
---

# Login

Setelah setup awal, setiap membuka aplikasi Anda akan melihat halaman **Login**.

![Login — daftar akun](/img/screens/login-accounts.png)

## Cara Login

1. Pilih akun pada daftar **Pilih Akun** (kartu berisi nama dan peran: **Admin** atau **Kasir**).
2. Masukkan kata sandi di kolom **Kata sandi**; tombol **Masuk** aktif setelah akun dipilih.
3. Klik **Masuk** atau tekan `Enter`.

![Login — kata sandi](/img/screens/login-password.png)

Aplikasi memverifikasi kata sandi terhadap hash bcrypt yang tersimpan. Jika cocok, sesi disimpan di perangkat dan Anda diarahkan ke **Beranda**.

:::warning Kata Sandi Salah
Jika kata sandi salah, muncul pesan **"Kata sandi salah"** di form dan percobaan dicatat di audit trail. Silakan coba lagi.
:::

![Login — kata sandi salah](/img/screens/login-error.png)

## Sesi Tersimpan

Sesi login disimpan di penyimpanan lokal perangkat. Selama akun masih ada dan belum menekan **Keluar** di Pengaturan, aplikasi membuka Beranda tanpa meminta kata sandi lagi. Jika akun dihapus, sesi otomatis dibersihkan.
