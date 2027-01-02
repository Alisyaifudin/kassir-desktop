import { useState } from "react";
import { Effect } from "effect";
import { FileDown, FileJson } from "lucide-react";
import { Button } from "~/components/ui/button";
import { useMutation } from "~/components/Loader";
import { saveBytes, saveJson } from "~/lib/export";
import { Link } from "~/services/route/react";
import { labelOf, type PeriodKind } from "~/services/report/period";
import { service } from "~/services";
import { toReportJson } from "~/services/report/print";
import { pageData, type ReportSnapshot } from "./data";
import { PaneSkeleton } from "./z-Loading";
import { ReportErrorFallback } from "./z-Error";
import { useReportData } from "./use-report-data";
import { useReportPdf, renderReportPdf } from "./use-pdf";

/** What closing a period is called, per kind. */
const CLOSE_LABEL: Record<PeriodKind, string> = {
  day: "Buat laporan",
  week: "Buat laporan mingguan",
  month: "Buat laporan bulanan",
  quarter: "Buat laporan kuartalan",
  year: "Buat laporan tahunan",
};

/**
 * The printable report: the PDF document, its two downloads, and the close-period
 * action. Kept as its own view beside the Sankey — the document is what gets
 * printed, the Sankey is what gets read on screen.
 */
export function Viewer() {
  return (
    <pageData.Gate
      keys={["report"]}
      pulse={<PaneSkeleton />}
      error={(error) => <ReportErrorFallback error={error} />}
    >
      {({ report }) => <Body report={report} />}
    </pageData.Gate>
  );
}

function Body({ report }: { report: ReportSnapshot }) {
  const { kind, range, totals, days, started } = report;
  const rangeLabel = labelOf(kind, range);
  const data = useReportData(report);

  const { url, error } = useReportPdf(data);
  const close = useMutation(() =>
    kind === "day"
      ? service.report.set.startDay(range.start, range.end)
      : service.report.set.close(kind, range.start, range.end),
  );

  const incomplete = totals.unclassified + totals.stale;
  const firstIncomplete = days.find((row) => row.unclassified > 0 || row.stale > 0);
  const firstIncompleteDay = firstIncomplete?.day ?? range.start;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-1 pb-2">
        <div>
          <h2 className="text-base font-bold">Dokumen laporan</h2>
          <p className="text-xs text-muted-foreground">{rangeLabel}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {started ? null : (
            <Button
              className="h-8"
              disabled={close.pending || incomplete > 0}
              onClick={() => void close.mutate(undefined)}
            >
              {CLOSE_LABEL[kind]}
            </Button>
          )}
          <Download kind="pdf" data={data} disabled={!started} />
          <Download kind="json" data={data} disabled={!started} />
        </div>
      </div>

      {incomplete > 0 ? (
        <div className="shrink-0 rounded-md border border-amber-500/40 bg-amber-50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {totals.unclassified > 0 ? <p>{totals.unclassified} baris belum diklasifikasi.</p> : null}
          {totals.stale > 0 ? (
            <p>{totals.stale} baris rekamannya berubah setelah diklasifikasi.</p>
          ) : null}
          <Link
            to={`/records?view=classify&time=${firstIncompleteDay}`}
            behavior="push"
            className="mt-1 inline-block font-semibold underline"
          >
            Buka klasifikasi
          </Link>
        </div>
      ) : null}

      {close.error === null ? null : (
        <p className="shrink-0 text-sm text-destructive" role="alert">
          {close.error.message}
        </p>
      )}

      <div className="min-h-0 flex-1">
        {!started ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center">
            <p className="text-base font-semibold">Laporan belum dibuat</p>
            <p className="text-sm text-muted-foreground">{rangeLabel}</p>
            {incomplete > 0 ? (
              <p className="text-sm text-muted-foreground">
                Selesaikan klasifikasinya dulu, lalu buat laporannya.
              </p>
            ) : null}
          </div>
        ) : error !== null ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center">
            <p className="text-base font-semibold">PDF gagal disiapkan</p>
            <p className="text-sm text-muted-foreground">{error}</p>
          </div>
        ) : url === null ? (
          <PaneSkeleton />
        ) : (
          // Dev caveat (REPORT.md §6): this box runs WebKitGTK, where an embedded
          // PDF is a blank box. The shipped build is WebView2, where it is not.
          <iframe
            src={url}
            title={`Laporan ${rangeLabel}`}
            className="h-full w-full rounded-md border"
          />
        )}
      </div>
    </div>
  );
}

/**
 * One of the two downloads.
 *
 * The PDF is rendered again rather than taken from the viewer's blob URL: a
 * download must not depend on a preview having been drawn, and `renderReportPdf`
 * returns bytes so `saveBytes` can write them.
 */
function Download({
  kind,
  data,
  disabled,
}: {
  kind: "pdf" | "json";
  data: Parameters<typeof toReportJson>[0];
  disabled: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setFailed(null);
    try {
      const name = `laporan-${data.range}`;
      const saved =
        kind === "pdf"
          ? await Effect.runPromise(
              Effect.flatMap(Effect.promise(() => renderReportPdf(data)), (bytes) =>
                saveBytes(name, "pdf", bytes),
              ),
            )
          : await Effect.runPromise(saveJson(name, toReportJson(data)));
      if (saved === null) setFailed(null);
    } catch (cause) {
      setFailed(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        className="h-8 gap-1.5 px-2.5 text-sm"
        disabled={disabled || busy}
        onClick={() => void run()}
        title={failed ?? undefined}
      >
        {kind === "pdf" ? <FileDown className="size-4" /> : <FileJson className="size-4" />}
        {kind === "pdf" ? "PDF" : "JSON"}
      </Button>
      {failed === null ? null : (
        <span className="text-xs text-destructive" role="alert">
          gagal
        </span>
      )}
    </div>
  );
}
