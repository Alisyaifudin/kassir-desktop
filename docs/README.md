# Dokumentasi Kassir

Situs dokumentasi Kassir dibangun dengan [Docusaurus](https://docusaurus.io/) 3.8.

## Struktur

- `docs/` — konten dokumentasi berbahasa Indonesia (sidebar digenerate otomatis dari folder).
- `src/pages/index.tsx` — halaman beranda situs.
- `static/img/screens/` — screenshot aplikasi yang dipakai dokumentasi (disalin dari `ui-screenshots/`).
- `ui-screenshots/` — katalog lengkap screenshot (desktop 1440×900 & phone 390×844), manifest `captures.json`, serta harness `capture.mjs`/`seed.mjs`.
- `blog/` — tulisan rilis.

## Pengembangan

Butuh [Bun](https://bun.sh/).

```bash
cd docs
bun install
bun run start        # dev server Docusaurus (buka browser)
bun run build        # build statis ke ./build
bun run serve        # sajikan hasil build
bun run typecheck    # tsc
```

Halaman docs disajikan di bawah `baseUrl: /kassir-desktop/` (GitHub Pages). Jangan mengubah `baseUrl` tanpa menyesuaikan workflow deploy.

## Memperbarui screenshot

1. Dari root repo, jalankan Vite dev server: `bun run dev --host 127.0.0.1`.
2. Jalankan capture: `cd docs/ui-screenshots && bun capture.mjs` (opsional: `RESUME=1`, `FLOWS=...`, `VPS=...`).
3. Salin screenshot yang dipakai dokumentasi dari `ui-screenshots/desktop-1440x900/` dan `ui-screenshots/phone-390x844/` ke `static/img/screens/`.
4. Perbarui `captures.json`/`UI_SCREENSHOTS.md` mengikuti hasil capture (otomatis).

## Deploy

Push ke branch `docs` memicu `.github/workflows/deploy-docs.yml` untuk membangun dan men-publish ke GitHub Pages.
