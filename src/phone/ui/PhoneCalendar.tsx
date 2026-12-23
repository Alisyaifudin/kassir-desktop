import { useMemo, useState } from "react";
import { Temporal } from "temporal-polyfill";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { formatDate, monthNames } from "~/lib/date";
import { cn, numeric } from "~/lib/utils";
import { PhoneSheet } from "./PhoneSheet";

type CalendarGranularity = "day" | "instant";

/**
 * Phone single-date trigger + bottom sheet. Mirrors the desktop Calendar API
 * (including `granularity: "instant"`), but renders a phone-friendly month grid
 * with 44px day cells inside a bottom sheet.
 */
export function PhoneCalendar({
  time,
  setTime,
  mode: modeInit = "day",
  granularity = "day",
  children,
  className,
}: {
  time: number;
  setTime: (time: number) => void;
  mode?: "day" | "month" | "year";
  granularity?: CalendarGranularity;
  children?: React.ReactNode;
  className?: string;
}) {
  const tz = Temporal.Now.timeZoneId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"day" | "month" | "year">(modeInit);
  const original = Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(tz);
  const clock = {
    hours: original.hour,
    minutes: original.minute,
    seconds: original.second,
    milliseconds: original.millisecond,
  };
  const pick = (year: number, month: number, day: number) => {
    const first = Temporal.ZonedDateTime.from({ timeZone: tz, year, month, day: 1 });
    const picked = first.with({ day: Math.min(day, first.daysInMonth) });
    return (granularity === "instant" ? picked.add(clock) : picked).epochMilliseconds;
  };
  const [viewMs, setViewMs] = useState(time);
  const date = Temporal.Instant.fromEpochMilliseconds(viewMs).toZonedDateTimeISO(tz).startOfDay();
  const today = Temporal.Now.instant().toZonedDateTimeISO(tz).startOfDay();
  const [yearInput, setYearInput] = useState(date.year);

  const days = useMemo(() => {
    const startOfMonth = Temporal.ZonedDateTime.from({
      timeZone: tz,
      year: date.year,
      month: date.month,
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
        inside: curr.month === date.month && curr.year === date.year,
      });
    }
    return out;
  }, [date, tz]);

  function openSheet(next: boolean) {
    if (next) {
      setMode(modeInit);
      setViewMs(time);
      setYearInput(Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(tz).year);
    }
    setOpen(next);
  }

  function commit(nextTime: number) {
    setTime(nextTime);
    setOpen(false);
  }

  function shiftMonth(months: number) {
    setViewMs(date.add(Temporal.Duration.from({ months })).epochMilliseconds);
  }

  const title =
    mode === "year" ? "Pilih tahun" : mode === "month" ? "Pilih bulan" : "Pilih tanggal";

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
        {children === undefined ? <CalendarLabel mode={modeInit} time={time} /> : children}
        <CalendarDays className="size-5 shrink-0" />
      </Button>

      <PhoneSheet
        open={open}
        onOpenChange={openSheet}
        title={title}
        footer={
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            onClick={() => {
              const ms = pick(today.year, today.month, today.day);
              commit(ms);
            }}
          >
            Hari Ini
          </Button>
        }
      >
        {mode === "day" ? (
          <div className="flex flex-col gap-3">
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
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 px-3 text-base font-semibold"
                onClick={() => setMode("month")}
              >
                {monthNames[date.month]} {date.year}
              </Button>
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
                const selected = day.ms === date.epochMilliseconds;
                const isToday = day.ms === today.epochMilliseconds;
                return (
                  <button
                    key={day.ms}
                    type="button"
                    onClick={() => {
                      const picked = Temporal.Instant.fromEpochMilliseconds(day.ms)
                        .toZonedDateTimeISO(tz);
                      commit(pick(picked.year, picked.month, picked.day));
                    }}
                    aria-label={formatDate(day.ms, "long")}
                    aria-pressed={selected || undefined}
                    className={cn(
                      "flex h-11 min-w-0 items-center justify-center rounded-lg text-sm tabular-nums transition-colors hover:bg-accent",
                      selected && "bg-primary text-primary-foreground hover:bg-primary/90",
                      isToday && !selected && "border border-primary font-semibold text-primary",
                      !day.inside && "opacity-45",
                    )}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {mode === "month" ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Tahun sebelumnya"
                className="size-11"
                onClick={() =>
                  setViewMs(date.subtract(Temporal.Duration.from({ years: 1 })).epochMilliseconds)
                }
              >
                <ChevronLeft className="size-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 px-3 text-base font-semibold"
                onClick={() => setMode("year")}
              >
                {date.year}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Tahun berikutnya"
                className="size-11"
                onClick={() =>
                  setViewMs(date.add(Temporal.Duration.from({ years: 1 })).epochMilliseconds)
                }
              >
                <ChevronRight className="size-5" />
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: 12 }).map((_, i) => (
                <Button
                  key={i}
                  type="button"
                  variant={
                    date.month === i + 1 && date.year === Temporal.Instant.fromEpochMilliseconds(time)
                      .toZonedDateTimeISO(tz).year
                      ? "default"
                      : "ghost"
                  }
                  className="min-h-11"
                  onClick={() => {
                    const next = Temporal.ZonedDateTime.from({
                      timeZone: tz,
                      year: date.year,
                      month: i + 1,
                      day: 1,
                    });
                    setViewMs(next.epochMilliseconds);
                    if (modeInit === "month") {
                      const day = granularity === "instant" ? original.day : 1;
                      commit(pick(date.year, i + 1, day));
                    } else {
                      setMode("day");
                    }
                  }}
                >
                  {monthNames[i + 1]}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {mode === "year" ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = numeric.safeParse(new FormData(event.currentTarget).get("year"));
              if (!parsed.success || !Number.isInteger(parsed.data)) return;
              const year = Math.min(Math.max(parsed.data, 1900), 2100);
              if (modeInit === "year") {
                const month = granularity === "instant" ? original.month : 1;
                const day = granularity === "instant" ? original.day : 1;
                commit(pick(year, month, day));
              } else {
                setYearInput(year);
                setViewMs(
                  Temporal.ZonedDateTime.from({ timeZone: tz, year, month: 1, day: 1 })
                    .epochMilliseconds,
                );
                setMode("month");
              }
            }}
          >
            <Input
              type="number"
              name="year"
              aria-label="Tahun"
              value={yearInput}
              onChange={(event) => setYearInput(Number(event.currentTarget.value))}
              className="min-h-11"
            />
            <Button type="submit" className="min-h-11 w-full">
              Pilih tahun
            </Button>
          </form>
        ) : null}
      </PhoneSheet>
    </>
  );
}

function CalendarLabel({ time, mode }: { time: number; mode?: "day" | "month" | "year" }) {
  const tz = Temporal.Now.timeZoneId();
  const date = Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(tz);
  switch (mode) {
    case "day":
      return <span className="font-normal tabular-nums">{formatDate(time).replace(/-/g, "/")}</span>;
    case "month":
      return (
        <span className="font-normal">
          {monthNames[date.month]} {date.year}
        </span>
      );
    case "year":
      return <span className="font-normal">{date.year}</span>;
  }
}
