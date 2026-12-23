import { useEffect } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import { MONTHS } from "~/lib/date";
import { Temporal } from "temporal-polyfill";
import { tz } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneDateRange } from "~/phone/ui/PhoneDateRange";
import { DAY_MS, INTERVALS, PRESETS, useRange, weekRange } from "./use-range";

/** Short Indonesian date for phone controls: "22 Nov 2026". */
export function phoneDate(ms: number): string {
  const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz);
  return `${date.day} ${MONTHS[date.month - 1]} ${date.year}`;
}

export function PhoneRangeControls({
  mode,
  showInterval,
}: {
  mode: "product" | "date" | "week";
  showInterval: boolean;
}) {
  if (mode === "week") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium text-muted-foreground">Transaksi per minggu</p>
        <PhoneWeekPicker />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <PhonePresets mode={mode} />
      <PhoneCustomRange />
      {showInterval ? <PhoneIntervals /> : null}
    </div>
  );
}

function PhonePresets({ mode }: { mode: "product" | "date" }) {
  const { preset, setPreset } = useRange();
  const options = PRESETS.filter((option) => mode === "product" || option.key !== "today");
  return (
    <div
      role="group"
      aria-label="Periode"
      className="phone-scroll-x phone-fade-x -mx-4 flex items-center gap-2 px-4"
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={preset === option.key}
          onClick={() => setPreset(option.key)}
          className={cn(
            "min-h-11 shrink-0 rounded-full border px-4 text-sm transition-colors",
            preset === option.key
              ? "border-primary bg-primary/10 font-medium text-primary"
              : "border-border bg-card text-muted-foreground hover:bg-muted/60",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PhoneCustomRange() {
  const { from, to, setRange } = useRange();
  return (
    <PhoneDateRange
      range={[from, to - DAY_MS]}
      setRange={(start, end) => setRange(start, end + DAY_MS)}
      className="min-h-11 rounded-xl border bg-card px-3 py-2"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm tabular-nums">
        <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 truncate">
          {phoneDate(from)} – {phoneDate(to - DAY_MS)}
        </span>
      </span>
    </PhoneDateRange>
  );
}

function PhoneIntervals() {
  const { interval, setInterval } = useRange();
  return (
    <div
      role="group"
      aria-label="Lebar titik"
      className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
    >
      {INTERVALS.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={interval === option.key}
          onClick={() => setInterval(option.key)}
          className={cn(
            "min-h-11 rounded-lg text-sm font-medium transition-colors",
            interval === option.key
              ? "bg-foreground text-background shadow-sm"
              : "text-muted-foreground hover:bg-background/60",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One week at a time, matching the desktop WeekPicker's snapping logic. */
function PhoneWeekPicker() {
  const { from, to, setRange } = useRange();
  const { from: start, to: end } = weekRange(to - DAY_MS);

  useEffect(() => {
    if (from !== start || to !== end) setRange(start, end);
  }, [from, to, start, end, setRange]);

  const shift = (weeks: number) => {
    const next = weekRange(start + weeks * 7 * DAY_MS);
    setRange(next.from, next.to);
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        size="icon"
        variant="outline"
        aria-label="Minggu sebelumnya"
        className="size-11 shrink-0 rounded-xl"
        onClick={() => shift(-1)}
      >
        <ChevronLeft className="size-5" />
      </Button>
      <PhoneCalendar
        time={start}
        setTime={(time) => {
          const next = weekRange(time);
          setRange(next.from, next.to);
        }}
        className="min-h-11 flex-1 justify-center rounded-xl border bg-card px-3 text-sm"
      >
        <span className="flex min-w-0 flex-1 items-center justify-center gap-2 text-sm tabular-nums">
          <span className="min-w-0 truncate">
            {phoneDate(start)} – {phoneDate(end - DAY_MS)}
          </span>
          <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-primary" />
        </span>
      </PhoneCalendar>
      <Button
        type="button"
        size="icon"
        variant="outline"
        aria-label="Minggu berikutnya"
        className="size-11 shrink-0 rounded-xl"
        onClick={() => shift(1)}
      >
        <ChevronRight className="size-5" />
      </Button>
    </div>
  );
}
