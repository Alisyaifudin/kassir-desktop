import { useEffect, useState } from "react";
import { Effect, Stream } from "effect";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Clock } from "lucide-react";
import { Loader, useQuery } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { Slider } from "~/components/ui/slider";
import { service } from "~/services";
import type { HourStat, WeekdayStat } from "~/services/analytics";
import { useRange, weekRange } from "../use-range";
import {
  ChartFrame,
  COLORS,
  RADIUS_TOP,
  TOOLTIP_STYLE,
  countTick,
  countTooltip,
  money,
} from "../z-Chart";
import {
  PHONE_CHART_GEOMETRY,
  PHONE_CHART_MARGIN,
  PhoneAnalyticsBoundary,
  PhoneAnalyticsLoading,
  PhoneStat,
  PhoneStatGrid,
} from "../phone-parts";

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const HOUR_KEY = "analytics.hour-window";
const DEFAULT_HOURS: HourWindow = [8, 21];
type HourWindow = [number, number];

function parseHours(value: unknown): HourWindow {
  if (!Array.isArray(value) || value.length !== 2) return DEFAULT_HOURS;
  const [start, end] = value;
  const valid = (hour: unknown) =>
    typeof hour === "number" && Number.isInteger(hour) && hour >= 0 && hour <= 24;
  if (!valid(start) || !valid(end) || start >= end) return DEFAULT_HOURS;
  return [start, end];
}

/** Same device-preference store as the desktop page, copied phone-side. */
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

  const save = (next: HourWindow) => {
    void Effect.runPromise(service.store.set(HOUR_KEY, next).pipe(Effect.ignore));
  };

  return { hours, setHours, save } as const;
}

function hourLabel(label: unknown): string {
  return `Pukul ${String(label)}.00`;
}

/** Phone Waktu: week navigator is in the shell; KPIs, slider and charts here. */
export default function PhoneTimePage() {
  const { from, to, setRange } = useRange();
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
    <PhoneAnalyticsBoundary>
      <Loader res={res} fallback={<PhoneAnalyticsLoading />}>
        {({ data }) => (
          <Body hours={data[0]} weekdays={data[1]} onThisWeek={() => {
            const week = weekRange(Date.now());
            setRange(week.from, week.to);
          }} />
        )}
      </Loader>
    </PhoneAnalyticsBoundary>
  );
}

export function Body({
  hours,
  weekdays,
  onThisWeek,
}: {
  hours: HourStat[];
  weekdays: WeekdayStat[];
  onThisWeek: () => void;
}) {
  const geo = PHONE_CHART_GEOMETRY;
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
  const omzet = hours.reduce((sum, row) => sum + row.total, 0);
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

  const hourWindowNote = (
    <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      Jendela jam yang dihitung: {String(start).padStart(2, "0")}.00 –{" "}
      {String(end).padStart(2, "0")}.00.
    </p>
  );

  if (total === 0) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col items-center gap-2 rounded-2xl border bg-card px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Clock aria-hidden="true" className="size-6" />
          </span>
          <p className="text-base font-medium">Belum ada penjualan</p>
          <p className="text-sm text-muted-foreground">
            Tidak ada penjualan pada minggu ini. Coba pindah ke minggu lain atau lihat minggu ini.
          </p>
          <Button type="button" className="min-h-11 w-full" onClick={onThisWeek}>
            Lihat minggu ini
          </Button>
        </div>
        {hourWindowNote}
      </div>
    );
  }

  const maxDay = Math.max(1, ...byDay.map((row) => row.count));

  return (
    <div className="flex flex-col gap-3">
      <PhoneStatGrid>
        <PhoneStat
          label="Penjualan"
          value={`${total.toLocaleString("id-ID")} transaksi`}
          hint="masuk minggu ini"
          tone="text-emerald-600 dark:text-emerald-400"
        />
        <PhoneStat
          label="Jam tersibuk"
          value={busiestHour === null ? "—" : `${String(busiestHour.hour).padStart(2, "0")}.00`}
          hint={busiestHour === null ? undefined : `${busiestHour.count} transaksi`}
        />
        <PhoneStat
          label="Hari tersibuk"
          value={busiestDay.label}
          hint={`${busiestDay.count} transaksi`}
        />
        <PhoneStat label="Omzet" value={money(omzet)} hint={`${total} transaksi masuk`} />
      </PhoneStatGrid>

      <ChartFrame
        title="Jam sibuk"
        hint="Transaksi masuk per jam pada minggu ini"
        label="Grafik transaksi per jam"
        className="rounded-2xl"
        chartClassName="h-56"
        action={
          <span className="text-xs text-muted-foreground tabular-nums">
            {String(start).padStart(2, "0")}.00 – {String(end).padStart(2, "0")}.00
          </span>
        }
      >
        <div className="flex h-full flex-col gap-2">
          <Slider
            className="h-11"
            min={0}
            max={24}
            step={1}
            minStepsBetweenThumbs={1}
            value={[start, end]}
            thumbLabels={["Jam mulai", "Jam selesai"]}
            onValueChange={(value) => setHours([value[0]!, value[1]!])}
            onValueCommit={(value) => save([value[0]!, value[1]!])}
          />
          <div className="min-h-0 flex-1">
            {windowTotal === 0 ? (
              <div className="flex h-full min-h-40 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed px-4 text-center">
                <p className="text-sm font-medium text-foreground">
                  Tidak ada transaksi pada jendela jam ini
                </p>
                <p className="text-xs text-muted-foreground">
                  Semua transaksi minggu ini terjadi di luar {windowLabel}. Geser jendela jam untuk
                  melihatnya.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shown} margin={PHONE_CHART_MARGIN}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={geo.tick} interval={0} minTickGap={12} />
                  <YAxis
                    tick={geo.tick}
                    width={geo.yWidth}
                    tickFormatter={countTick}
                    allowDecimals={false}
                  />
                  <Tooltip {...TOOLTIP_STYLE} labelFormatter={hourLabel} formatter={countTooltip} />
                  <Bar dataKey="count" name="Transaksi" fill={COLORS.omzet} radius={RADIUS_TOP} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </ChartFrame>

      <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
        <div className="flex flex-col">
          <h2 className="text-sm font-semibold">Pola hari</h2>
          <p className="text-xs text-muted-foreground">Transaksi masuk per hari dalam minggu ini</p>
        </div>
        <div className="flex flex-col gap-1">
          {byDay.map((row) => (
            <div key={row.label} className="flex min-h-11 items-center gap-3">
              <span className="w-16 shrink-0 text-sm">{row.label}</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                  style={{ width: `${(row.count / maxDay) * 100}%` }}
                />
              </div>
              <span className="w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {row.count} transaksi
              </span>
            </div>
          ))}
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Total omzet pada jam tersibuk: {busiestHour === null ? "—" : money(busiestHour.omzet)}.
      </p>
    </div>
  );
}
