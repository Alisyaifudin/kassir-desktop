import { useEffect, useMemo, useRef, useState } from "react";
import { Effect } from "effect";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileJson,
  FileText,
  Info,
  ListChecks,
} from "lucide-react";
import { useMutation } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { useTime } from "~/hooks/use-time";
import { saveBytes, saveJson } from "~/lib/export";
import { cn } from "~/lib/utils";
import { Link, useLocation } from "~/services/route/react";
import { service } from "~/services";
import { labelOf, PERIOD_KINDS, rangeOf, step, type PeriodKind } from "~/services/report/period";
import { toReportJson } from "~/services/report/print";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useSetPhoneTitle } from "~/phone/ui/PhoneTitle";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { pageData, reportSources, type ReportSnapshot } from "./data";
import { renderReportPdf } from "./use-pdf";
import { usePhoneReportPdf } from "./phone-pdf";
import { useReportData } from "./use-report-data";
import { usePeriod } from "./use-period";
import { useView } from "./use-view";
import { SankeyView } from "./Sankey/z-SankeyView";
import { DebtInfo } from "./z-DebtInfo";

const PERIOD_TAB: Record<PeriodKind, string> = {
  day: "Hari",
  week: "Minggu",
  month: "Bulan",
  quarter: "Kuartal",
  year: "Tahun",
};

const CLOSE_LABEL: Record<PeriodKind, string> = {
  day: "Buat laporan",
  week: "Buat laporan mingguan",
  month: "Buat laporan bulanan",
  quarter: "Buat laporan kuartalan",
  year: "Buat laporan tahunan",
};

/** Phone Laporan: a period report — Sankey or printable document. */
export default function PhoneReportPage() {
  const [{ time }] = useTime();
  const [period] = usePeriod();
  const [view] = useView();

  const range = useMemo(() => rangeOf(period, time), [period, time]);
  const { start, end } = range;
  const sources = useMemo(() => reportSources({ start, end }, period), [start, end, period]);

  return (
    <pageData.Provider sources={sources} deps={[start, end, period]}>
      <Screen time={time} period={period} view={view} />
    </pageData.Provider>
  );
}

function Screen({
  time,
  period,
  view,
}: {
  time: number;
  period: PeriodKind;
  view: "sankey" | "dokumen";
}) {
  useSetPhoneTitle("Laporan");

  return (
    <main className="relative flex h-full min-h-0 flex-col">
      <PhoneReportHeader time={time} period={period} view={view} />
      <div className="shrink-0 px-4 pb-1">
        <DebtInfo />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {view === "sankey" ? <SankeyView /> : <PhoneDocument period={period} />}
      </div>
    </main>
  );
}

function PhoneReportHeader({
  time,
  period,
  view,
}: {
  time: number;
  period: PeriodKind;
  view: "sankey" | "dokumen";
}) {
  const [{ yesterday, tomorrow }, setTime] = useTime();
  const [, setPeriod] = usePeriod();
  const [, setView] = useView();
  const label = labelOf(period, rangeOf(period, time));
  const previous = period === "day" ? yesterday : step(period, time, -1);
  const next = period === "day" ? tomorrow : step(period, time, 1);
  const periodRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = periodRowRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    active?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [period]);

  return (
    <div className="flex flex-none flex-col gap-2 px-4 pt-3 pb-2">
      <div
        ref={periodRowRef}
        className="phone-scroll-x phone-fade-x -mx-4 flex min-h-11 shrink-0 items-center gap-2 px-4"
      >
        {PERIOD_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={period === kind}
            onClick={() => setPeriod(kind)}
            className={cn(
              "min-h-11 shrink-0 rounded-none border px-4 text-sm transition-colors",
              period === kind
                ? "border-foreground bg-foreground font-medium text-background"
                : "border-border bg-card text-muted-foreground",
            )}
          >
            {PERIOD_TAB[kind]}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={`${PERIOD_TAB[period]} sebelumnya`}
          className="size-11 shrink-0 rounded-none"
          onClick={() => setTime(previous)}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <PhoneCalendar
          time={time}
          setTime={(picked) => setTime(picked)}
          mode={period === "year" ? "year" : period === "day" ? "day" : "month"}
          className="min-h-11 flex-1 justify-center rounded-none border bg-card px-3 text-sm"
        >
          <span className="flex min-w-0 flex-1 items-center justify-center gap-2 text-sm font-medium">
            <span className="min-w-0 truncate">{label}</span>
          </span>
        </PhoneCalendar>
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={`${PERIOD_TAB[period]} berikutnya`}
          className="size-11 shrink-0 rounded-none"
          onClick={() => setTime(next)}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-none bg-muted p-1">
        {(["sankey", "dokumen"] as const).map((face) => (
          <button
            key={face}
            type="button"
            aria-pressed={view === face}
            onClick={() => setView(face)}
            className={cn(
              "min-h-11 rounded-lg text-sm font-medium transition-colors",
              view === face
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:bg-background/60",
            )}
          >
            {face === "sankey" ? "Sankey" : "Dokumen"}
          </button>
        ))}
      </div>

      <Button variant="outline" className="min-h-11 w-full gap-1.5" asChild>
        <Link to={`/records?view=classify&time=${time}`} behavior="push">
          <ListChecks className="size-4" />
          Buka klasifikasi
        </Link>
      </Button>
    </div>
  );
}

function PhoneDocument({ period: activePeriod }: { period: PeriodKind }) {
  return (
    <pageData.Gate
      keys={["report"]}
      pulse={<PhoneViewerSkeleton />}
      error={(error) => <PhoneError error={error} />}
    >
      {({ report }) => <DocumentBody period={activePeriod} report={report} />}
    </pageData.Gate>
  );
}

function DocumentBody({
  report,
}: {
  period: PeriodKind;
  report: ReportSnapshot;
}) {
  const { kind, range, totals, days, started } = report;
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "report:dokumen"));
  const rangeLabel = labelOf(kind, range);
  const data = useReportData(report);
  const { url, error, retry } = usePhoneReportPdf(started ? data : null);
  const close = useMutation(() =>
    kind === "day"
      ? service.report.set.startDay(range.start, range.end)
      : service.report.set.close(kind, range.start, range.end),
  );

  const incomplete = totals.unclassified + totals.stale;
  const firstIncomplete = days.find((row) => row.unclassified > 0 || row.stale > 0);
  const firstIncompleteDay = firstIncomplete?.day ?? range.start;
  const totalLines = totals.categories.reduce((sum, row) => sum + row.total, 0);
  const recordCount = days.reduce((sum, row) => sum + row.records, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
        <section className="flex flex-col gap-1 rounded-none border bg-card p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Total laporan</p>
              <p className="text-2xl font-semibold tabular-nums">
                Rp{totalLines.toLocaleString("id-ID")}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-none px-2 py-0.5 text-[11px] font-semibold",
                incomplete > 0
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                  : started
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {!started ? "Draf" : incomplete > 0 ? "Draf" : "Siap"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {recordCount} rekaman · {totals.lines} baris · {rangeLabel}
          </p>
        </section>

        {incomplete > 0 ? (
          <div className="flex flex-col gap-2 rounded-none border border-amber-500/40 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="flex items-start gap-2">
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
              <div className="min-w-0 text-sm">
                {totals.unclassified > 0 ? (
                  <p className="font-medium">{totals.unclassified} baris belum diklasifikasi</p>
                ) : null}
                {totals.stale > 0 ? (
                  <p className="font-medium">{totals.stale} baris berubah setelah diklasifikasi</p>
                ) : null}
              </div>
            </div>
            <Link
              to={`/records?view=classify&time=${firstIncompleteDay}`}
              behavior="push"
              className="flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-amber-800 underline-offset-4 hover:underline dark:text-amber-200"
            >
              Lihat yang belum
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        ) : null}

        {!started ? (
          <section className="flex flex-col items-center gap-3 rounded-none border bg-card px-5 py-8 text-center">
            <span className="flex size-14 items-center justify-center rounded-none bg-primary/10 text-primary">
              <FileText aria-hidden="true" className="size-7" />
            </span>
            <div className="flex flex-col gap-1">
              <p className="text-base font-semibold">Belum ada laporan</p>
              <p className="text-sm text-muted-foreground">
                Belum ada laporan untuk {rangeLabel}. Buat laporan dari {recordCount} rekaman.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              asChild
            >
              <Link to={`/records?view=classify&time=${range.start}`} behavior="push">
                Lihat rekaman
              </Link>
            </Button>
            <p className="text-xs text-muted-foreground">
              Setelah dibuat, laporan muncul di sini dan bisa diunduh PDF atau JSON.
            </p>
          </section>
        ) : (
          <>
            <section className="flex flex-col gap-2 rounded-none border bg-card p-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold">Ringkasan kategori</h2>
                <span className="text-xs text-muted-foreground">{rangeLabel}</span>
              </div>
              {totals.categories.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Belum ada kategori yang terpakai pada periode ini.
                </p>
              ) : (
                <ul className="flex flex-col divide-y">
                  {totals.categories.map((row) => (
                    <li
                      key={`${row.categoryId}:${row.mode}`}
                      className="flex items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {row.categoryName}
                        {row.mode === "outcoming" ? (
                          <span className="text-muted-foreground"> · keluar</span>
                        ) : null}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        Rp{row.total.toLocaleString("id-ID")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums">Rp{totalLines.toLocaleString("id-ID")}</span>
              </div>
              {totals.excluded.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {totals.excluded.length} baris diabaikan (tidak masuk total).
                </p>
              ) : null}
            </section>

            {error !== null ? (
              <PhoneErrorState
                title="PDF gagal disiapkan"
                description="Gagal menyiapkan PDF laporan. Coba periksa ruang penyimpanan."
                detail={error}
                onRetry={retry}
                className="mx-0 my-0"
              />
            ) : url === null ? (
              <div className="flex flex-col gap-2 rounded-none border bg-card p-3" aria-busy="true">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-64 w-full rounded-none" />
              </div>
            ) : (
              <div className="overflow-hidden rounded-none border bg-card">
                <iframe
                  src={url}
                  title={`Laporan ${rangeLabel}`}
                  className="h-[420px] w-full rounded-none"
                />
              </div>
            )}

            <div className="flex items-start gap-2 rounded-none bg-muted/40 p-3 text-xs text-muted-foreground">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <p>
                Laporan dihitung ulang dari klasifikasi terbaru. Unduh PDF untuk dokumen cetak atau
                JSON untuk pengolahan lanjutan.
              </p>
            </div>
          </>
        )}

        {close.error === null ? null : (
          <p className="text-xs text-destructive" role="alert">
            {close.error.message}
          </p>
        )}
      </div>

      <div className="shrink-0 border-t bg-background px-4 pt-3 pb-3">
        {!started ? (
          <>
            <p className="pb-2 text-center text-xs text-muted-foreground">
              {incomplete > 0
                ? "Selesaikan klasifikasi untuk membuat laporan."
                : `${recordCount} rekaman siap dilaporkan`}
            </p>
            <Button
              type="button"
              className="min-h-12 w-full"
              disabled={close.pending || incomplete > 0}
              onClick={() => void close.mutate(undefined)}
            >
              {close.pending ? "Menyiapkan…" : CLOSE_LABEL[kind]}
            </Button>
          </>
        ) : (
          <>
            <p className="pb-2 text-center text-xs text-muted-foreground">
              {error !== null ? "PDF gagal · JSON siap diunduh" : `Laporan ${rangeLabel}`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <PhoneDownload kind="json" data={data} disabled={!started} />
              <PhoneDownload kind="pdf" data={data} disabled={!started} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PhoneDownload({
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
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        type="button"
        variant={kind === "pdf" ? "default" : "outline"}
        className="min-h-12 w-full gap-1.5"
        disabled={disabled || busy}
        onClick={() => void run()}
      >
        {kind === "pdf" ? (
          <FileDown aria-hidden="true" className="size-4" />
        ) : (
          <FileJson aria-hidden="true" className="size-4" />
        )}
        {kind === "pdf" ? "Unduh PDF" : "Unduh JSON"}
      </Button>
      {failed === null ? null : (
        <span className="text-[11px] text-destructive" role="alert">
          {failed}
        </span>
      )}
    </div>
  );
}

function PhoneError({ error }: { error: { message: string } }) {
  const refresh = pageData.useRefresh();
  return (
    <PhoneErrorState
      title="Laporan bermasalah"
      description="Data laporan belum bisa dibaca. Coba lagi setelah masalahnya hilang."
      detail={error.message}
      onRetry={() => refresh("report", "flows")}
      className="mx-4 my-4"
    />
  );
}

function PhoneViewerSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 py-2" aria-busy="true" aria-label="Memuat laporan">
      <Skeleton className="h-11 w-full rounded-none" />
      <Skeleton className="h-20 w-full rounded-none" />
      <Skeleton className="h-32 w-full rounded-none" />
    </div>
  );
}
