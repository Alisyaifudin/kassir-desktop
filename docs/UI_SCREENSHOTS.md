# UI Screenshot Catalog

The full catalog, latest screenshots, manifest, and reproduction harness live in [`ui-screenshots/`](ui-screenshots/).

- Catalog: [`ui-screenshots/UI_SCREENSHOTS.md`](ui-screenshots/UI_SCREENSHOTS.md)
- Desktop 1440×900 screenshots in `ui-screenshots/desktop-1440x900/`
- Phone 390×844 screenshots in `ui-screenshots/phone-390x844/`
- Manifest: `ui-screenshots/captures.json`
- Reproduce: start Vite on `127.0.0.1:1420` (`bun run dev --host 127.0.0.1` from repo root), then `cd docs/ui-screenshots && bun capture.mjs`

Screenshots used by the documentation site are copied into `static/img/screens/`.
