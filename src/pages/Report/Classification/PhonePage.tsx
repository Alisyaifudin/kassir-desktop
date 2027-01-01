import { useMemo } from "react";
import { useSelected } from "~/hooks/use-selected";
import { useTime } from "~/hooks/use-time";
import { useSetPhoneTitle } from "~/phone/ui/PhoneTitle";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Sparkles,
  Tags,
  X,
} from "lucide-react";
import { useMutation } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { capitalize, cn } from "~/lib/utils";
import { formatDate, formatTime, hourOf } from "~/lib/date";
import { Link, useLocation } from "~/services/route/react";
import { rangeOf, labelOf } from "~/services/report/period";
import type { ReportDay } from "~/services/report";
import { classificationSources, pageData, startDay } from "./data";
import { PhoneClassifier } from "./PhoneDetail";
import { useAutoClassify } from "./use-auto-classify";
import { useHour } from "./use-hour";

/**
 * Phone classification: one day, its records, and the full-screen record walk.
 * The period report lives on its own route (`/report`), so this screen never
 * shows period tabs or a report viewer.
 */
export default function PhoneClassificationPage() {
  const [{ time }] = useTime();
  const { start, end } = useMemo(() => rangeOf("day", time), [time]);
  const sources = useMemo(() => classificationSources({ start, end }), [start, end]);

  return (
    <pageData.Provider sources={sources} deps={[start, end]}>
      <Screen time={time} />
    </pageData.Provider>
  );
}

function Screen({ time }: { time: number }) {
  const [selected, setSelected] = useSelected();
  const [hour] = useHour();
  const showClassifier = selected !== null;
  useSetPhoneTitle("Klasifikasi");

  return (
    <main className="relative flex h-full min-h-0 flex-col">
      <div
        aria-hidden={showClassifier || undefined}
        className="flex min-h-0 flex-1 flex-col"
      >
        <PhoneClassificationHeader time={time} hour={hour} />
        <PhoneClassificationList time={time} hour={hour} onPick={(id) => setSelected(id)} />
      </div>

      {showClassifier ? (
        <div className="absolute inset-0 z-20 flex min-h-0 flex-col overflow-hidden">
          <pageData.Gate
            keys={["day", "categories"]}
            delay={0}
            pulse={null}
            error={(error) => <PhoneError error={error} />}
          >
            {({ day, categories }) => {
              const records =
                hour === null
                  ? day.records
                  : day.records.filter((record) => hourOf(record.date) === hour);
              return (
                <PhoneClassifier
                  records={records}
                  recordId={selected}
                  categories={categories}
                  onBack={() => setSelected(null)}
                  onDone={() => setSelected(null)}
                />
              );
            }}
          </pageData.Gate>
        </div>
      ) : null}
    </main>
  );
}

function PhoneClassificationHeader({ time, hour }: { time: number; hour: number | null }) {
  const [{ yesterday, tomorrow }, setTime] = useTime();
  const [, setHour] = useHour();
  const label = labelOf("day", rangeOf("day", time));

  return (
    <div className="flex flex-none flex-col gap-2 px-4 pt-3 pb-2">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Hari sebelumnya"
          className="size-11 shrink-0 rounded-none"
          onClick={() => setTime(yesterday)}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <PhoneCalendar
          time={time}
          setTime={(picked) => setTime(picked)}
          mode="day"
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
          aria-label="Hari berikutnya"
          className="size-11 shrink-0 rounded-none"
          onClick={() => setTime(tomorrow)}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>

      {hour === null ? null : (
        <div className="flex items-center justify-between gap-2 rounded-none border border-sky-500/40 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
          <span className="font-semibold tabular-nums">
            Filter jam {hour.toString().padStart(2, "0")}:00–{hour === 23 ? "24" : (hour + 1).toString().padStart(2, "0")}:00
          </span>
          <Button
            type="button"
            variant="ghost"
            className="h-8 gap-1 px-2 text-xs"
            onClick={() => setHour(null)}
          >
            <X className="size-3.5" />
            Hapus
          </Button>
        </div>
      )}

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

function PhoneClassificationList({
  time,
  hour,
  onPick,
}: {
  time: number;
  hour: number | null;
  onPick: (id: string) => void;
}) {
  return (
    <pageData.Gate
      keys={["day"]}
      pulse={<PhoneListSkeleton />}
      error={(error) => <PhoneError error={error} />}
    >
      {({ day }) => (
        <DayList day={day} time={time} hour={hour} onPick={onPick} />
      )}
    </pageData.Gate>
  );
}

function DayList({
  day,
  time,
  hour,
  onPick,
}: {
  day: ReportDay;
  time: number;
  hour: number | null;
  onPick: (id: string) => void;
}) {
  const { start, end } = rangeOf("day", time);
  const { pending, error, mutate } = useMutation(() => startDay(start, end));
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "report:klasifikasi"));
  const records =
    hour === null ? day.records : day.records.filter((record) => hourOf(record.date) === hour);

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

  if (records.length === 0) {
    return (
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className="rounded-none border border-border bg-card">
          <PhoneEmptyState
            icon={<FileText aria-hidden="true" className="size-6" />}
            title="Tidak ada rekaman pada jam ini"
            description="Hapus filter jam untuk melihat seluruh hari."
          />
        </div>
      </div>
    );
  }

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
                {day.records.length} rekaman menunggu klasifikasi untuk {formatDate(time, "long")}.
              </p>
            </div>
          </div>
        ) : null}

        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">Rekaman hari ini</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {records.length} rekaman
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {records.map((record) => (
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

function PhoneError({ error }: { error: { message: string } }) {
  const refresh = pageData.useRefresh();
  return (
    <PhoneErrorState
      title="Klasifikasi bermasalah"
      description="Data klasifikasi belum bisa dibaca. Coba lagi setelah masalahnya hilang."
      detail={error.message}
      onRetry={() => refresh("day", "progress", "categories")}
      className="mx-4 my-4"
    />
  );
}

function PhoneListSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-4 py-2" aria-busy="true" aria-label="Memuat klasifikasi">
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-24 w-full rounded-none" />
      ))}
    </div>
  );
}
