import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Sparkles,
  Tags,
} from "lucide-react";
import { useDelayedFlag, useMutation } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { useSelected } from "~/hooks/use-selected";
import { useTime } from "~/hooks/use-time";
import { saveBytes, saveJson } from "~/lib/export";
import { formatDate, formatTime } from "~/lib/date";
import { capitalize, cn } from "~/lib/utils";
import { Link, useLocation, useSearchParams } from "~/services/route/react";
import { service } from "~/services";
import type { ReportDay } from "~/services/report";
import {
  labelOf,
  PERIOD_KINDS,
  rangeOf,
  step,
  type PeriodKind,
} from "~/services/report/period";
import { toReportJson } from "~/services/report/print";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useSetPhoneTitle } from "~/phone/ui/PhoneTitle";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { pageData, reportSources, startDay, type ReportSnapshot } from "./data";
import { PhoneClassifier } from "./PhoneDetail";
import { usePeriod } from "./use-period";
import { useAutoClassify } from "./use-auto-classify";
import { renderReportPdf } from "./use-pdf";
import { usePhoneReportPdf } from "./phone-pdf";
import { useReportData } from "./use-report-data";
import { useView } from "./use-view";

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

function useOpenKlasifikasiDay() {
  const [, setSearch] = useSearchParams();
  return useCallback(
    (day: number) => {
      setSearch(
        (old) => {
          const next = new URLSearchParams(old);
          next.set("time", day.toString());
          next.delete("selected");
          next.delete("view");
          return next;
        },
        { replace: true },
      );
    },
    [setSearch],
  );
}

/** Phone Laporan: list, full-screen classifier and viewer over the same reads. */
export default function PhoneReportPage() {
  const [{ time }] = useTime();
  const [period] = usePeriod();
  const [view] = useView();

  const range = useMemo(() => rangeOf(period, time), [period, time]);
  const day = useMemo(() => rangeOf("day", time), [time]);

  const { start: dayStart, end: dayEnd } = day;
  const { start: rangeStart, end: rangeEnd } = range;
  const sources = useMemo(
    () =>
      reportSources(
        { start: dayStart, end: dayEnd },
        { start: rangeStart, end: rangeEnd },
        period,
      ),
    [dayStart, dayEnd, rangeStart, rangeEnd, period],
  );

  return (
    <pageData.Provider sources={sources} deps={[day.start, day.end, range.start, range.end]}>
      <Screen time={time} view={view} period={period} />
    </pageData.Provider>
  );
}

function Screen({
  time,
  view,
  period,
}: {
  time: number;
  view: "klasifikasi" | "laporan";
  period: PeriodKind;
}) {
  const [selected, setSelected] = useSelected();
  const busy = useDelayedFlag(pageData.useStatus("day") === "refreshing");
  useSetPhoneTitle("Laporan");
  const showClassifier = view === "klasifikasi" && selected !== null;

  return (
    <main className="relative flex h-full min-h-0 flex-col">
      <div
        aria-hidden={showClassifier || undefined}
        aria-busy={busy}
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          busy && "pointer-events-none opacity-50"
        )}
      >
        <PhoneReportHeader time={time} view={view} period={period} />
        {view === "laporan" ? (
          <PhoneViewer period={period} />
        ) : (
          <PhoneKlasifikasi time={time} />
        )}
      </div>

      {showClassifier ? (
        <div className="absolute inset-0 z-20 flex min-h-0 flex-col overflow-hidden">
          <pageData.Gate
            keys={["day", "categories"]}
            delay={0}
            pulse={null}
            error={(error) => <PhoneError error={error} />}
          >
            {({ day, categories }) => (
              <PhoneClassifier
                records={day.records}
                recordId={selected}
                categories={categories}
                onBack={() => setSelected(null)}
                onDone={() => setSelected(null)}
              />
            )}
          </pageData.Gate>
        </div>
      ) : null}
    </main>
  );
}

function PhoneReportHeader({
  time,
  view,
  period,
}: {
  time: number;
  view: "klasifikasi" | "laporan";
  period: PeriodKind;
}) {
  const [{ yesterday, tomorrow }, setTime] = useTime();
  const [, setView] = useView();
  const label = labelOf(period, rangeOf(period, time));
  const previous = period === "day" ? yesterday : step(period, time, -1);
  const next = period === "day" ? tomorrow : step(period, time, 1);

  return (
    <div className="flex flex-none flex-col gap-2 px-4 pt-3 pb-2">
      <div className="grid grid-cols-2 gap-1 rounded-none bg-muted p-1">
        {(["klasifikasi", "laporan"] as const).map((face) => (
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
            {face === "klasifikasi" ? "Klasifikasi" : "Laporan"}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={`${period === "day" ? "Hari" : PERIOD_TAB[period]} sebelumnya`}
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
          aria-label={`${period === "day" ? "Hari" : PERIOD_TAB[period]} berikutnya`}
          className="size-11 shrink-0 rounded-none"
          onClick={() => setTime(next)}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Counter />
        </div>
        <Button variant="outline" className="min-h-11 shrink-0 gap-1.5 px-3" asChild>
          <Link to="/report/categories" behavior="push">
            <Tags className="size-4" />
            Kategori
          </Link>
        </Button>
      </div>

      <PhoneAutoClassify time={time} />
    </div>
  );
}

/**
 * Re-runs `Buat laporan`'s seed for this day: fills the goods lines that arrived
 * after the report was opened, without overwriting what the operator chose.
 */
function PhoneAutoClassify({ time }: { time: number }) {
  const { pending, run } = useAutoClassify(time);
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 w-full gap-1.5"
      disabled={pending}
      onClick={() => void run()}
    >
      <Sparkles className="size-4" />
      {pending ? "Mengklasifikasi…" : "Klasifikasi otomatis"}
    </Button>
  );
}

function Counter() {
  return (
    <pageData.Gate keys={["progress"]} pulse={null} delay={0} error={() => null}>
      {({ progress }) => (
        <div className="rounded-none bg-muted/40 px-3 py-2 text-xs">
          {progress.unclassified > 0 ? (
            <p className="tabular-nums text-muted-foreground">
              <span className="font-semibold text-foreground">{progress.unclassified}</span> dari{" "}
              {progress.lines} baris belum jelas
            </p>
          ) : progress.stale > 0 ? (
            <p className="tabular-nums text-amber-700 dark:text-amber-300">
              <span className="font-semibold">{progress.stale}</span> baris berubah setelah
              diklasifikasi
            </p>
          ) : (
            <p className="text-muted-foreground">Semua baris sudah jelas</p>
          )}
        </div>
      )}
    </pageData.Gate>
  );
}

function PhoneKlasifikasi({ time }: { time: number }) {
  const [, setSelected] = useSelected();
  return (
    <pageData.Gate
      keys={["day"]}
      pulse={<PhoneListSkeleton />}
      error={(error) => <PhoneError error={error} />}
    >
      {({ day }) => <DayList day={day} time={time} onPick={(id) => setSelected(id)} />}
    </pageData.Gate>
  );
}

function DayList({
  day,
  time,
  onPick,
}: {
  day: ReportDay;
  time: number;
  onPick: (id: string) => void;
}) {
  const { start, end } = rangeOf("day", time);
  const { pending, error, mutate } = useMutation(() => startDay(start, end));
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "report:klasifikasi"));

  if (day.records.length === 0) {
    return (
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className="rounded-none border border-border bg-card">
          <PhoneEmptyState
            icon={<FileText aria-hidden="true" className="size-6" />}
            title="Tidak ada transaksi"
            description="Tidak ada transaksi pada hari ini, jadi belum ada yang bisa diklasifikasi."
          />
        </div>
      </div>
    );
  }

  const incoming = day.records.filter((row) => row.mode === "incoming").length;
  const outgoing = day.records.length - incoming;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
        {!day.started ? (
          <div className="flex items-start gap-2 rounded-none border border-amber-500/40 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-none bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <AlertCircle aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Belum ada laporan</p>
              <p className="text-xs">
                {day.records.length} rekaman menunggu klasifikasi untuk{" "}
                {formatDate(time, "long")}.
              </p>
            </div>
          </div>
        ) : null}

        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">Rekaman hari ini</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {day.records.length} rekaman
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {day.records.map((record) => (
            <button
              key={record.id}
              type="button"
              onClick={() => onPick(record.id)}
              className="flex min-h-11 w-full items-start justify-between gap-2 rounded-none border bg-card p-3 text-left transition-colors hover:bg-muted/40"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-base font-semibold tabular-nums">
                    {formatTime(record.date)}
                  </span>
                  <span className="text-base font-semibold tabular-nums">
                    Rp{Math.round(record.grandTotal).toLocaleString("id-ID")}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {capitalize(record.cashier)} · {record.lines} baris
                </span>
                <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span
                    className={cn(
                      "rounded-none px-2 py-0.5 text-[11px] font-medium",
                      record.unclassified > 0 || record.stale > 0
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
                    )}
                  >
                    {record.unclassified > 0
                      ? "Belum diklasifikasi"
                      : record.stale > 0
                        ? "Rekaman berubah"
                        : "Selesai"}
                  </span>
                  <span
                    className={cn(
                      "rounded-none px-2 py-0.5 text-[11px] font-medium",
                      record.mode === "incoming"
                        ? "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300"
                        : "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
                    )}
                  >
                    {record.mode === "incoming" ? "Masuk" : "Keluar"}
                  </span>
                  {record.isCredit ? (
                    <span className="rounded-none bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:bg-red-900/40 dark:text-red-300">
                      Kredit
                    </span>
                  ) : null}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>

        <p className="text-xs text-muted-foreground">
          Klasifikasi tiap item sebelum laporan bisa dibuat.
        </p>
        {day.started ? (
          <p className="text-xs text-muted-foreground tabular-nums">
            {incoming} masuk · {outgoing} keluar
          </p>
        ) : null}
      </div>

      <div className="shrink-0 border-t bg-background px-4 pt-3 pb-3">
        <p className="pb-2 text-center text-xs text-muted-foreground tabular-nums">
          {day.records.length} rekaman · {formatDate(time, "long")}
        </p>
        {error === null ? null : (
          <p className="pb-2 text-center text-xs text-destructive" role="alert">
            {error.message}
          </p>
        )}
        <Button
          type="button"
          className="min-h-12 w-full"
          disabled={pending}
          onClick={() => void mutate(undefined)}
        >
          {pending ? "Menyiapkan…" : "Buat laporan"}
        </Button>
      </div>
    </div>
  );
}

function PhoneViewer({ period }: { period: PeriodKind }) {
  return (
    <pageData.Gate
      keys={["report"]}
      pulse={<PhoneViewerSkeleton />}
      error={(error) => <PhoneError error={error} />}
    >
      {({ report }) => <ViewerBody period={period} report={report} />}
    </pageData.Gate>
  );
}

function ViewerBody({ period: activePeriod, report }: { period: PeriodKind; report: ReportSnapshot }) {
  const { kind, range, totals, days, started } = report;
  const [, setPeriod] = usePeriod();
  const [, setView] = useView();
  const openKlasifikasiDay = useOpenKlasifikasiDay();
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(
    phoneSlot(pathname, search, `report:laporan:${activePeriod}`),
  );
  const periodRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = periodRowRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    active?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [activePeriod]);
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
  const totalLines = totals.categories.reduce((sum, row) => sum + row.total, 0);
  const recordCount = days.reduce((sum, row) => sum + row.records, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
        <div
          ref={periodRowRef}
          className="phone-scroll-x phone-fade-x -mx-4 flex min-h-11 shrink-0 items-center gap-2 px-4"
        >
          {PERIOD_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={activePeriod === kind}
              onClick={() => setPeriod(kind)}
              className={cn(
                "min-h-11 shrink-0 rounded-none border px-4 text-sm transition-colors",
                activePeriod === kind
                  ? "border-foreground bg-foreground font-medium text-background"
                  : "border-border bg-card text-muted-foreground",
              )}
            >
              {PERIOD_TAB[kind]}
            </button>
          ))}
        </div>

        {activePeriod !== "day" ? (
          <details className="rounded-none border bg-card p-3">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-medium">
              <span className="flex items-center gap-2">
                <ListChecks aria-hidden="true" className="size-4 text-primary" />
                Pilih hari pada periode ini
              </span>
              <span className="text-xs text-muted-foreground">{days.length} hari</span>
            </summary>
            <div className="mt-2 flex flex-col gap-2 border-t pt-2">
              {days.length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada hari berisi transaksi.</p>
              ) : (
                days.map((row) => {
                  const complete = row.unclassified === 0 && row.stale === 0;
                  return (
                    <button
                      key={row.day}
                      type="button"
                      onClick={() => openKlasifikasiDay(row.day)}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-none border px-3 py-2 text-left text-sm"
                    >
                      <span className="min-w-0 truncate">{formatDate(row.day, "long")}</span>
                      <span className="shrink-0 text-right text-xs">
                        <span className="block text-muted-foreground tabular-nums">
                          {row.records} rekaman
                        </span>
                        <span
                          className={cn(
                            "font-semibold",
                            complete ? "text-emerald-600" : "text-amber-600",
                          )}
                        >
                          {complete ? "lengkap" : `${row.unclassified + row.stale} baris`}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </details>
        ) : null}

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
            {recordCount} rekaman · {totals.lines} baris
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
                  <p className="font-medium">
                    {totals.stale} baris berubah setelah diklasifikasi
                  </p>
                ) : null}
                <p className="text-xs">
                  {totals.unclassified > 0
                    ? 'Masuk ke "Lainnya" bila laporan diunduh.'
                    : "Periksa ulang klasifikasinya sebelum menutup periode."}
                </p>
              </div>
            </div>
            {firstIncomplete === undefined ? null : (
              <button
                type="button"
                onClick={() => openKlasifikasiDay(firstIncomplete.day)}
                className="flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-amber-800 underline-offset-4 hover:underline dark:text-amber-200"
              >
                Lihat yang belum
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
            )}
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
                Belum ada laporan untuk {formatDate(range.start, "long")}. Buat laporan dari{" "}
                {recordCount} rekaman hari ini.
              </p>
            </div>
            <span className="rounded-none bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              {recordCount} rekaman · {formatDate(range.start, "long")}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              onClick={() => setView("klasifikasi")}
            >
              Lihat {recordCount} rekaman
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
                : `${recordCount} rekaman siap diklasifikasi`}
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
      onRetry={() => refresh("day", "progress", "categories", "report")}
      className="mx-4 my-4"
    />
  );
}

function PhoneListSkeleton() {
  return (
    <div
      className="flex flex-col gap-2 px-4 py-2"
      aria-busy="true"
      aria-label="Memuat laporan"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-24 w-full rounded-none" />
      ))}
    </div>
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
