---
sidebar_position: 13
---

# Arsitektur & Teknis

Dokumentasi teknis untuk pengembang. Untuk detail perilaku sinkronisasi, lihat `SYNC-V2.md` di root repo; untuk screenshot UI lengkap, lihat `docs/ui-screenshots/UI_SCREENSHOTS.md`.

## Tech Stack

### Frontend
- **React 19** + **TypeScript 5.6**
- **React Router 7** — hash router; halaman diimpor eager, `lazy()` hanya untuk chunk berat (recharts, pdf-lib)
- **Tailwind CSS 4** + primitif shadcn-style di `src/components/ui` (Radix UI)
- **Effect-TS 3** — service, layer, `SubscriptionRef` / `Stream` untuk state
- **@xstate/store** + Tauri Store — preferensi perangkat
- **TanStack Form** & **TanStack Table**; **Zod** untuk validasi
- **xstate**, **Motion**, **lucide-react**, **sonner**, **Temporal polyfill**, **decimal.js**

### Backend (Rust / Tauri v2)
- **Tauri v2** + plugin `sql`, `store`, `fs`, `dialog`, `log`, `prevent-default`, `single-instance`
- **bcrypt** — hash & verifikasi kata sandi
- **`trial-plugin-sql` / sqlx** — SQLite lokal `sqlite:data.db`
- **`printpdf`** — struk thermal dan laporan PDF A4; **`winprint`** — cetak ke printer Windows
- **HTTP/NDJSON & WebSocket** untuk sync v2 (`src-tauri/src/sync*.rs`)
- **zip** untuk cadangan; **image** untuk optimasi gambar; **keyring** untuk vault token

### Database
- **Satu database**: `sqlite:data.db`; tabel keranjang aktif `tx_*` ikut di dalamnya (migrasi 43), bukan `tx.db` terpisah
- Migrasi SQL berurutan dan **append-only** di `src-tauri/src/database/{01-10,…,61-70}/migration-NN.sql`; fingerprint dicatat di `migration-checksums.json`
- Primary key TEXT (ULID/kunci deterministik untuk baris yang harus sama antar-perangkat)
- Setiap entitas tersinkron memiliki `*_updated_at`, `*_sync_at`, dan (umumnya) `*_deleted_at`

## Struktur Proyek

```text
src/
├── components/        # UI bersama (Show, Loader, page-data Gate, primitif ui/)
├── e2e/               # harness tier-0: sql.js, store browser, shim Tauri
├── hooks/             # hook reusable (media query, user, day start, ...)
├── layouts/           # shell authenticated + topbar + shortcuts
├── lib/               # util murni: money, receipt, date, activity renderer, search
├── middleware/        # penjaga route
├── pages/             # halaman per domain + sub-halaman + komponen z-*
├── phone/             # sistem layout phone (PhoneTopbar, PhoneDock, PhoneSheet)
├── server/            # panggilan API
├── services/          # lapisan data Effect per domain (db, product, record, sync, ...)
└── store/             # preferensi perangkat via Tauri Store

src-tauri/src/
├── database/          # migrasi SQL + checksum
├── auth.rs            # hash_password / verify_password
├── printer.rs         # get_printers / print_receipt
├── receipt/           # layout struk thermal
├── report/            # layout & render PDF laporan
├── backup.rs          # backup_data (.zip)
├── export.rs          # export_file / export_bytes
├── archive.rs         # export_activity_archive
├── graph.rs           # product_graph_* (Jaringan produk)
├── image_opt.rs       # image_optimize_* / image_adopt
├── sync*.rs           # sync_pull/push/merge/live/blob/vault
└── capabilities/      # izin Tauri

docs/
├── docs/              # konten Docusaurus (Bahasa Indonesia)
├── ui-screenshots/    # capture.mjs, seed.mjs, flows-extra.mjs, captures.json, PNG
└── static/img/        # logo & gambar situs
```

## Pola Data & State (Effect)

- **Service memiliki state; komponen berlangganan.** Service Effect menyimpan `SubscriptionRef<T>` dan mengekspos `changes: Stream<T>`.
- `useStream(changes)` membaca state sebagai `Result<T, E>`; `Loader`/`LoaderMany` merutekan loading/error.
- `useMutation(service.fn)` menjalankan penulisan; subscriber memperbarui diri tanpa cache global atau `revalidate()`.
- **`pageData`** (`src/components/page-data`, skill `.pi/skills/page-data.md`) memecah pembacaan per kunci independen dengan `pageData.Provider` + `pageData.Gate`, placeholder per nilai, dan tinggi kartu yang dicadangkan (`ROWS_FLOOR`).
- **Error** memakai class tagged (`_tag`) dan `Effect.fail`; tidak ada lempar error atau `try/catch` mentah di jalur data.
- Modul domain mengekspor barrel dengan operasi berkelompok (`get`, `set`, `add`, `delete`, ...), satu operasi per file.

## Routing & Layout

- Hash router (`createHashRouter`) dengan layout authenticated sebagai pembungkus; redirect ke `/login` bila belum masuk.
- Halaman diimpor **eager**; `lazy()` hanya untuk recharts (Analytics) dan pdf-lib (receipt).
- **Breakpoint phone** `max-width: 29.999rem` (`~480px`): komponen `withPhone(desktop, phone)` memilih implementasi phone dengan topbar, dock bawah (`Beranda · Toko · Pengaturan`), bottom sheet, dan target sentuh ≥44px.
- Halaman admin dibungkus `AdminOnly` dengan fallback per halaman (mis. Laporan → Riwayat untuk kasir).

## Sinkronisasi v2

- **Sepuluh grup independen**: `money`, `customer`, `supplier`, `method`, `social`, `extra`, `product`, `combo`, `record`, `report`.
- **Transport di Rust**: `sync.rs` (HTTP + NDJSON streaming via `Channel`), `sync_live.rs` (WebSocket), `sync_blob.rs` (gambar & sampul combo), `sync_vault.rs` (token di OS keyring), `sync_merge.rs` (merge dalam satu transaksi SQLite).
- **Kontrak wire** didefinisikan di `src/services/sync/schema.ts` (kolom kanonik, limit, definisi agregat).
- **Dua mode**: manual (tombol) dan langsung (opt-in, WebSocket, debounce push, pull terarah).
- **Satu produk**: `src/services/sync/one-product.ts` — push → snapshot pull → blob bergambar, tanpa menyentuh bookmark grup.
- Cursor: `sync_bookmark(group_name, seq)` dan `sync_parked_money(money_id, seq, row_json)`.

## PDF & Cetak

- **Struk**: `src-tauri/src/receipt/` menyusun layout teks/gambar dan `printer.rs` mengirim PDF ke printer Windows.
- **Laporan**: `src-tauri/src/report/` menggambar A4 dengan subset font; frontend menerima byte lewat IPC dan menyediakan unduhan PDF/JSON.

## Testing & CI

| Lapisan | Alat | Cakupan |
| --- | --- | --- |
| Unit/integration | `bun test` | Service, util, komponen (happy-dom), migrasi |
| Tier-0 e2e | Playwright + `e2e.html` | App React asli + SQLite via sql.js, testMatch `e2e/**/*.e2e.ts` |
| Native e2e | MCP bridge (`bun run tauri:dev`) | Interaksi aplikasi Tauri asli (bukan suite deterministik) |
| CI | `bun scripts/ci.ts` | `--fast`: rustfmt + tsc + eslint; default: + clippy, cargo test, bun test, vite build; `--full`: + Playwright |

Aturan proyek:
- Migrasi append-only dengan fingerprint; jangan mengedit file migrasi yang sudah dirilis.
- Setiap commit menaikkan versi patch di enam tempat (package.json, constants.ts, tauri.conf.json, Cargo.toml, Cargo.lock, specification.xml) dan `src/lib/version-sync.test.ts` memverifikasinya.
- `scripts/ci.ts` adalah cermin workflow rilis; gate baru di workflow wajib ditambahkan ke `GATES`.

## Katalog Screenshot UI

`docs/ui-screenshots/capture.mjs` menjalankan aplikasi melalui `e2e.html` pada Chromium dalam dua viewport (phone 390×844 dan desktop 1440×900), menyuntikkan seed SQL/localStorage (`seed.mjs`), dan menghasilkan `captures.json` + `UI_SCREENSHOTS.md`. Untuk memperbarui screenshot:

```bash
# dari root repo
bun run dev --host 127.0.0.1
# terminal lain
cd docs/ui-screenshots && bun capture.mjs
```
