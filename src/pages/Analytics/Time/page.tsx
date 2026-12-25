import { useEffect, useState } from "react";
import { Effect, Stream } from "effect";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Loader, useQuery } from "~/components/Loader";
import { Slider } from "~/components/ui/slider";
import { service } from "~/services";
import type { HourStat, WeekdayStat } from "~/services/analytics";
import { useRange } from "../use-range";
import {
  CHART_MARGIN,
  ChartEmpty,
  ChartFrame,
  COLORS,
  RADIUS_TOP,
  TOOLTIP_STYLE,
  chartGeometry,
  countTick,
  countTooltip,
  money,
} from "../z-Chart";
import { AnalyticsErrorBoundary, AnalyticsErrorFallback } from "../z-Error";
import { ChartSkeleton, SummarySkeleton } from "../z-Loading";
import { Stat } from "../z-Stat";

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

const HOUR_KEY = "analytics.hour-window";
/** 08.00–21.00: a shop's day, not the 24-hour axis nothing happens on. */
const DEFAULT_HOURS: HourWindow = [8, 21];

/** `[start, end)` in hours; `24` is midnight, the close of the last hour. */
type HourWindow = [number, number];

function parseHours(value: unknown): HourWindow {
  if (!Array.isArray(value) || value.length !== 2) return DEFAULT_HOURS;
  const [start, end] = value;
  const valid = (hour: unknown) =>
    typeof hour === "number" && Number.isInteger(hour) && hour >= 0 && hour <= 24;
  if (!valid(start) || !valid(end) || start >= end) return DEFAULT_HOURS;
  return [start, end];
}

/**
 * Which hours the "Jam sibuk" histogram covers. The choice is a device
 * preference — it belongs to this machine's screen, not to the report — so it
 * lives in the store and holds across restarts.
 */
function useHourWindow() {
  const [hours, setHours] = useState<HourWindow>(DEFAULT_HOURS);

  useEffect(() => {
    let alive = true;
    void Effect.runPromise(
      service.store
        .get<unknown>(HOUR_KEY)
        .pipe(Effect.match({ onFailure: () => DEFAULT_HOURS, onSuccess: parseHours })),
    ).then((value) => {
      if (alive) setHours(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Persist on release, not on every step of the drag.
  const save = (next: HourWindow) => {
    void Effect.runPromise(service.store.set(HOUR_KEY, next).pipe(Effect.ignore));
  };

  return { hours, setHours, save } as const;
}

/** The tooltip's heading for the hour histogram, stable across renders. */
function hourLabel(label: unknown): string {
  return `Pukul ${String(label)}.00`;
}

/** When the counter is busy: by hour of day, and by weekday of the week. */
export default function Page() {
  const { from, to } = useRange();
  const res = useQuery(
    () =>
      Stream.fromEffect(
        Effect.all([
          service.analytics.get.hours(from, to),
          service.analytics.get.weekdays(from, to),
        ]),
      ),
    [from, to],
  );

  return (
    <AnalyticsErrorBoundary fallback={AnalyticsErrorFallback}>
      <Loader
        res={res}
        fallback={
          <div className="flex flex-col gap-3">
            <SummarySkeleton />
            <ChartSkeleton />
          </div>
        }
      >
        {({ data }) => <Body hours={data[0]} weekdays={data[1]} />}
      </Loader>
    </AnalyticsErrorBoundary>
  );
}

export function Body({ hours, weekdays }: { hours: HourStat[]; weekdays: WeekdayStat[] }) {
  const geo = chartGeometry;
  const { hours: window, setHours, save } = useHourWindow();
  const [start, end] = window;

  const byHour = Array.from({ length: 24 }, (_, hour) => {
    const row = hours.find((item) => item.hour === hour);
    return {
      label: String(hour).padStart(2, "0"),
      count: row?.count ?? 0,
      omzet: row?.total ?? 0,
    };
  });
  const byDay = DAYS.map((label, index) => {
    const row = weekdays.find((item) => item.weekday === index + 1);
    return { label, count: row?.count ?? 0, omzet: row?.total ?? 0 };
  });
  const shown = byHour.slice(start, end);
  const windowLabel = `${String(start).padStart(2, "0")}.00–${String(end).padStart(2, "0")}.00`;
  const windowTotal = shown.reduce((sum, row) => sum + row.count, 0);

  const total = hours.reduce((sum, row) => sum + row.count, 0);
  const busiestHour =
    windowTotal === 0
      ? null
      : shown.reduce<{ hour: number; count: number; omzet: number }>(
          (best, row, index) =>
            row.count > best.count
              ? { hour: start + index, count: row.count, omzet: row.omzet }
              : best,
          { hour: start, count: 0, omzet: 0 },
        );
  const busiestDay = byDay.reduce((best, row) => (row.count > best.count ? row : best), byDay[0]!);

  if (total === 0) {
    return (
      <ChartFrame title="Waktu">
        <ChartEmpty>Belum ada penjualan pada minggu ini.</ChartEmpty>
      </ChartFrame>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Penjualan" value={`${total.toLocaleString("id-ID")} transaksi`} />
        <Stat
          label="Jam tersibuk"
          value={busiestHour === null ? "—" : `${String(busiestHour.hour).padStart(2, "0")}.00`}
          hint={busiestHour === null ? undefined : `${busiestHour.count} transaksi`}
        />
        <Stat
          label="Hari tersibuk"
          value={busiestDay.label}
          hint={`${busiestDay.count} transaksi`}
        />
      </div>

      <ChartFrame
        title="Jam sibuk"
        hint="Transaksi masuk per jam pada minggu ini"
        label="Grafik transaksi per jam"
        action={
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground tabular-nums">
              {String(start).padStart(2, "0")}.00 &ndash; {String(end).padStart(2, "0")}.00
            </span>
            <Slider
              className="w-[240px]"
              min={0}
              max={24}
              step={1}
              minStepsBetweenThumbs={1}
              value={[start, end]}
              thumbLabels={["Jam mulai", "Jam selesai"]}
              onValueChange={(value) => setHours([value[0]!, value[1]!])}
              onValueCommit={(value) => save([value[0]!, value[1]!])}
            />
          </div>
        }
      >
        {windowTotal === 0 ? (
          <ChartEmpty>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                Tidak ada transaksi pada jendela jam ini
              </p>
              <p className="text-sm text-muted-foreground">
                Semua transaksi minggu ini terjadi di luar {windowLabel}. Geser jendela jam untuk
                melihatnya.
              </p>
            </div>
          </ChartEmpty>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={shown} margin={CHART_MARGIN}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={geo.tick} interval={0} minTickGap={12} />
              <YAxis
                tick={geo.tick}
                width={geo.yWidth}
                tickFormatter={countTick}
                allowDecimals={false}
              />
              <Tooltip
                {...TOOLTIP_STYLE}
                labelFormatter={hourLabel}
                formatter={countTooltip}
              />
              <Bar dataKey="count" name="Transaksi" fill={COLORS.omzet} radius={RADIUS_TOP} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartFrame>

      <ChartFrame
        title="Pola hari"
        hint="Transaksi masuk per hari dalam minggu ini"
        label="Grafik transaksi per hari"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={byDay} margin={CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={geo.tick} minTickGap={28} />
            <YAxis
              tick={geo.tick}
              width={geo.yWidth}
              tickFormatter={countTick}
              allowDecimals={false}
            />
            <Tooltip {...TOOLTIP_STYLE} formatter={countTooltip} />
            <Bar dataKey="count" name="Transaksi" fill={COLORS.net} radius={RADIUS_TOP} />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>

      <p className="text-sm text-muted-foreground">
        Total omzet pada jam tersibuk: {busiestHour === null ? "—" : money(busiestHour.omzet)}.
      </p>
    </div>
  );
}
