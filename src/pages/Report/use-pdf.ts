import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { log } from "~/lib/log";
import type { ReportData } from "~/services/report/print";

/**
 * A rendered report, as a blob URL an `<iframe>` can show.
 *
 * The bytes cross IPC as a raw body (`tauri::ipc::Response` in `report_pdf`), so
 * what arrives is an `ArrayBuffer`, not a JSON array of numbers. Nothing is
 * written to disk for a preview: no path is ever named, which is what lets
 * `capabilities/default.json` stay as narrow as it is.
 *
 * The URL is revoked when replaced and on unmount — an object URL pins its blob
 * for the life of the page, and a day of reports would hold every PDF the operator
 * looked at. Between changes the previous URL stays live until the replacement
 * arrives, so the iframe is not torn down at the start of a refetch.
 *
 * `data` must be memoised by the caller: it is the effect's dependency, and a
 * fresh object each render would re-render the PDF forever.
 */
export function useReportPdf(data: ReportData | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The URL is replaced, never blanked, while the next render is in flight: the
  // `<iframe>` keeps showing the previous report until the new bytes are ready,
  // so moving between dates does not unmount the viewer (and its white flash) on
  // every step. The blob of the URL we just left is revoked after the commit that
  // swapped in the next one, and the current one on unmount.
  useEffect(() => {
    if (url === null) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  useEffect(() => {
    if (data === null) {
      setUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let created: string | null = null;
    let committed = false;

    setError(null);
    void (async () => {
      try {
        const bytes = await invoke<ArrayBuffer>("report_pdf", { data });
        if (cancelled) return;
        created = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        committed = true;
        setUrl(created);
      } catch (cause) {
        log.error(cause instanceof Error ? cause : String(cause));
        if (cancelled) return;
        setUrl(null);
        setError("Gagal menyiapkan PDF laporan.");
      }
    })();

    return () => {
      cancelled = true;
      // A URL that was never handed to React (cancelled between create and set)
      // still belongs to this effect; one that was committed is revoked by the
      // effect above once the iframe has moved on.
      if (created !== null && !committed) URL.revokeObjectURL(created);
    };
  }, [data]);

  return { url, error };
}

/** The bytes, for the download path — which must not create a blob URL. */
export async function renderReportPdf(data: ReportData): Promise<Uint8Array> {
  const bytes = await invoke<ArrayBuffer>("report_pdf", { data });
  return new Uint8Array(bytes);
}
