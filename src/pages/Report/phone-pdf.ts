import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { log } from "~/lib/log";
import type { ReportData } from "~/services/report/print";

/**
 * Phone report PDF preview with an explicit retry. Same IPC and blob lifecycle
 * as the desktop hook, plus an attempt counter so "Coba lagi" re-renders.
 */
export function usePhoneReportPdf(data: ReportData | null) {
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Keep the previous document on screen until its replacement is ready; the
  // iframe should never be unmounted just because a new render started.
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
      if (created !== null && !committed) URL.revokeObjectURL(created);
    };
  }, [data, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { url, error, retry };
}
