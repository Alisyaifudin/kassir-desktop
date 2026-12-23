import { useMemo, useState } from "react";
import { Temporal } from "temporal-polyfill";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import { formatDate, monthNames } from "~/lib/date";
import { tz } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { PhoneSheet } from "./PhoneSheet";

const LOWEST = Temporal.ZonedDateTime.from({ timeZone: tz, year: 1900, month: 1, day: 1 }).startOfDay();
const HIGHEST = Temporal.ZonedDateTime.from({ timeZone: tz, year: 2100, month: 1, day: 1 }).startOfDay();

function clampTime(ms: number): number {
  if (ms >= HIGHEST.epochMilliseconds) return HIGHEST.epochMilliseconds;
  if (ms <= LOWEST.epochMilliseconds) return LOWEST.epochMilliseconds;
  return ms;
}

function zoned(ms: number): Temporal.ZonedDateTime {
  return Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz).startOfDay();
}

/**
 * Phone date-range trigger + bottom sheet.
 *
 * Staged single-month picker: choose Dari/Sampai, navigate months, tap a day,
 * Hari Ini, Selesai. Phone-only; desktop DateRange stays untouched.
 */
export function PhoneDateRange({
  range,
  setRange,
  className,
  children,
}: {
  className?: string;
  range: [number, number];
  setRange: (start: number, end: number) => void;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<0 | 1>(0);
  const [viewMs, setViewMs] = useState(() => zoned(range[0]).epochMilliseconds);

  const view = useMemo(() => zoned(viewMs), [viewMs]);
  const today = Temporal.Now.zonedDateTimeISO(tz).startOfDay();
  const days = useMemo(() => {
    const startOfMonth = Temporal.ZonedDateTime.from({
      timeZone: tz,
      year: view.year,
      month: view.month,
      day: 1,
    });
    const start = startOfMonth.subtract(Temporal.Duration.from({ days: startOfMonth.dayOfWeek - 1 }));
    const endOfMonth = startOfMonth.add(Temporal.Duration.from({ days: startOfMonth.daysInMonth - 1 }));
    const end = endOfMonth.add(Temporal.Duration.from({ days: 7 - endOfMonth.dayOfWeek + 1 }));
    const out: { ms: number; label: number; inside: boolean }[] = [];
    for (
      let curr = start;
      curr.epochMilliseconds < end.epochMilliseconds;
      curr = curr.add(Temporal.Duration.from({ days: 1 }))
    ) {
      out.push({
        ms: curr.epochMilliseconds,
        label: curr.day,
        inside: curr.month === view.month && curr.year === view.year,
      });
    }
    return out;
  }, [view]);

  function openSheet(next: boolean) {
    if (next) {
      setMode(0);
      setViewMs(zoned(range[0]).epochMilliseconds);
    }
    setOpen(next);
  }

  function shiftMonth(months: number) {
    const next = view.add(Temporal.Duration.from({ months }));
    const ms = Math.min(Math.max(next.epochMilliseconds, LOWEST.epochMilliseconds), HIGHEST.epochMilliseconds);
    setViewMs(zoned(ms).epochMilliseconds);
  }

  function pick(ms: number) {
    const picked = clampTime(ms);
    if (mode === 0) {
      setRange(picked, picked > range[1] ? picked : range[1]);
      setMode(1);
      setViewMs(zoned(picked).epochMilliseconds);
    } else {
      setRange(picked < range[0] ? picked : range[0], picked);
      setMode(0);
      setViewMs(zoned(picked).epochMilliseconds);
    }
  }

  const selected = mode === 0 ? zoned(range[0]) : zoned(range[1]);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={() => openSheet(true)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-left text-sm font-normal",
          className,
        )}
      >
        {children ?? (
          <span className="flex min-w-0 flex-1 items-center gap-2 tabular-nums">
            <span className="min-w-0 flex-1 break-words">
              {formatDate(range[0], "long")} &ndash; {formatDate(range[1], "long")}
            </span>
            <CalendarDays className="size-5 shrink-0" />
          </span>
        )}
      </Button>

      <PhoneSheet
        open={open}
        onOpenChange={openSheet}
        title="Pilih rentang tanggal"
        description="Pilih tanggal awal lalu tanggal akhir untuk rentang laporan."
        footer={
          <Button type="button" className="min-h-11 w-full" onClick={() => setOpen(false)}>
            Selesai
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={mode === 0 ? "default" : "outline"}
              aria-pressed={mode === 0}
              className="min-h-11"
              onClick={() => {
                setMode(0);
                setViewMs(zoned(range[0]).epochMilliseconds);
              }}
            >
              Dari
            </Button>
            <Button
              type="button"
              variant={mode === 1 ? "default" : "outline"}
              aria-pressed={mode === 1}
              className="min-h-11"
              onClick={() => {
                setMode(1);
                setViewMs(zoned(range[1]).epochMilliseconds);
              }}
            >
              Sampai
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-1 rounded-xl border bg-muted/30 p-3 text-sm">
            <p className="min-w-0">
              <b>Dari: </b>
              {formatDate(range[0], "long")}
            </p>
            <p className="min-w-0">
              <b>Sampai: </b>
              {formatDate(range[1], "long")}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Bulan sebelumnya"
              className="size-11"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft className="size-5" />
            </Button>
            <span className="text-base font-semibold">
              {monthNames[view.month]} {view.year}
            </span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Bulan berikutnya"
              className="size-11"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight className="size-5" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((day) => (
              <span key={day} className="py-1">
                {day}
              </span>
            ))}
            {days.map((day) => {
              const isStart = day.ms === zoned(range[0]).epochMilliseconds;
              const isEnd = day.ms === zoned(range[1]).epochMilliseconds;
              const inRange = day.ms >= range[0] && day.ms <= range[1];
              const isToday = day.ms === today.epochMilliseconds;
              const isSelected = day.ms === selected.epochMilliseconds;
              return (
                <button
                  key={day.ms}
                  type="button"
                  onClick={() => pick(day.ms)}
                  aria-label={formatDate(day.ms, "long")}
                  aria-pressed={isSelected || undefined}
                  className={cn(
                    "flex h-11 min-w-0 items-center justify-center rounded-lg text-sm tabular-nums transition-colors",
                    inRange && "bg-primary/10",
                    (isStart || isEnd) && "bg-primary text-primary-foreground hover:bg-primary/90",
                    !inRange && "hover:bg-accent",
                    isToday && !isStart && !isEnd && "border border-primary font-semibold text-primary",
                    !day.inside && "opacity-45",
                  )}
                >
                  {day.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                const ms = today.epochMilliseconds;
                setViewMs(zoned(ms).epochMilliseconds);
                if (mode === 0) {
                  setRange(ms, ms > range[1] ? ms : range[1]);
                } else {
                  setRange(ms < range[0] ? ms : range[0], ms);
                }
              }}
            >
              Hari Ini
            </Button>
            <span className="text-xs text-muted-foreground">
              {mode === 0 ? "Pilih tanggal awal" : "Pilih tanggal akhir"}
            </span>
          </div>
        </div>
      </PhoneSheet>
    </>
  );
}
