---
sidebar_position: 2
---

# Kantong Perubahan (Change)

Kantong dengan jenis **Perubahan** menyimpan saldo berjalan: setiap catatan baru diisi sebagai selisih yang ditambahkan ke saldo sebelum catatan itu.

## Cara Kerja

1. Buat kantong dengan jenis **Perubahan** (atau ubah jenisnya di Pengaturan kantong).
2. Saat menambah catatan, pilih jenis **Perubahan** dan isi **Nilai** sebagai selisih. Contoh: saldo 100.000, isi `-20.000` → saldo menjadi 80.000.
3. Bila jenis **Mutlak** dipilih, nilai yang diketik disimpan langsung sebagai saldo pada titik waktu itu.
4. Tabel riwayat menampilkan kolom **Selisih** (perubahan terhadap catatan sebelumnya) di samping **Nilai** (saldo berjalan).

:::info
Penjumlahan memakai aritmetika desimal agar saldo tidak melayang karena pembulatan floating-point. Nilai `value` yang tersimpan selalu saldo absolut pada saat catatan dibuat.
:::

## Contoh

| Waktu | Jenis catatan | Nilai diisi | Saldo tersimpan | Selisih |
| --- | --- | --- | --- | --- |
| Senin | Mutlak | 100.000 | 100.000 | — |
| Selasa | Perubahan | -20.000 | 80.000 | -20.000 |
| Rabu | Perubahan | +5.000 | 85.000 | +5.000 |

Kantong **Mutlak** tidak menampilkan kolom Selisih karena tidak ada saldo berjalan yang dapat diukur; setiap catatan berdiri sendiri.
