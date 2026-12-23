import { useMemo } from "react";
import { Effect, Stream } from "effect";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LineChart } from "lucide-react";
import { Loader, useQuery } from "~/components/Loader";
import { service } from "~/services";
import type { DailyStat, MarginStat } from "~/services/analytics";
import { bucketise } from "../util-bucket";
import { useRange, type Interval } from "../use-range";
import {
  ChartEmpty,
  ChartFrame,
  COLORS,
  RADIUS_TOP,
  TOOLTIP_STYLE,
  money,
  moneyTick,
  moneyTooltip,
} from "../z-Chart";
import {
  PHONE_CHART_GEOMETRY,
  PHONE_CHART_MARGIN,
  PhoneAnalyticsBoundary,
  PhoneAnalyticsLoading,
  PhoneStatGrid,
  PhoneStat,
} from "../phone-parts";

type NetBarProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radius?: number | [number, number, number, number];
  payload?: { net?: number };
};

function NetBar(props: NetBarProps) {
  const negative = (props.payload?.net ?? 0) < 0;
  return <Rectangle {...props} fill={negative ? COLORS.pengeluaran : COLORS.laba} radius={RADIUS_TOP} />;
}

/** Phone Arus Kas: 2x2 KPIs and full-width charts. */
export default function PhoneCashflowPage() {
  const { from, to, interval } = useRange();
  const res = useQuery(
    () =>
      Stream.fromEffect(
        Effect.all([
          service.analytics.get.daily(from, to),
          service.analytics.get.margins(from, to),
        ]),
      ),
    [from, to],
  );

  return (
    <PhoneAnalyticsBoundary>
      <Loader res={res} fallback={<PhoneAnalyticsLoading />}>
        {({ data }) => (
          <Body daily={data[0]} margins={data[1]} from={from} to={to} interval={interval} />
        )}
      </Loader>
    </PhoneAnalyticsBoundary>
  );
}

function Body({
  daily,
  margins,
  from,
  to,
  interval,
}: {
  daily: DailyStat[];
  margins: MarginStat[];
  from: number;
  to: number;
  interval: Interval;
}) {
  const geo = PHONE_CHART_GEOMETRY;
  const buckets = useMemo(
    () => bucketise(daily, margins, from, to, interval),
    [daily, margins, from, to, interval],
  );
  const incoming = daily.filter((row) => row.mode === "incoming");
  const outgoing = daily.filter((row) => row.mode === "outcoming");
  const omzet = incoming.reduce((sum, row) => sum + row.total, 0);
  const pengeluaran = outgoing.reduce((sum, row) => sum + row.total, 0);
  const sold = incoming.reduce((sum, row) => sum + row.count, 0);
  const bought = outgoing.reduce((sum, row) => sum + row.count, 0);
  const net = omzet - pengeluaran;
  const unit = interval === "day" ? "hari" : interval === "week" ? "minggu" : "bulan";

  if (sold === 0 && bought === 0) {
    return (
      <div className="flex flex-col gap-3">
        <ChartFrame title="Arus kas" className="rounded-2xl">
          <ChartEmpty>
            <span className="flex flex-col items-center gap-2">
              <LineChart aria-hidden="true" className="size-6" />
              Belum ada transaksi pada periode ini.
            </span>
          </ChartEmpty>
        </ChartFrame>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <PhoneStatGrid>
        <PhoneStat
          label="Omzet"
          value={money(omzet)}
          hint={`${sold} transaksi masuk`}
          tone="text-emerald-600 dark:text-emerald-400"
          hintTone="text-emerald-600 dark:text-emerald-400"
        />
        <PhoneStat
          label="Pengeluaran"
          value={money(pengeluaran)}
          hint={`${bought} transaksi keluar`}
        />
        <PhoneStat
          label="Arus kas bersih"
          value={money(net)}
          hint="omzet − pengeluaran"
          tone={net < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}
        />
        <PhoneStat label="Transaksi" value={String(sold)} hint={`masuk · ${bought} keluar`} />
      </PhoneStatGrid>

      <ChartFrame
        title="Omzet & pengeluaran"
        hint={`Per ${unit}`}
        label="Grafik omzet dan pengeluaran"
        className="rounded-2xl"
        action={
          <span className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span aria-hidden="true" className="size-2 rounded-full bg-blue-600" />
              Omzet
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden="true" className="size-2 rounded-full bg-red-600" />
              Pengeluaran
            </span>
          </span>
        }
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={buckets} margin={PHONE_CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={geo.tick} minTickGap={24} />
            <YAxis tick={geo.tick} width={geo.yWidth} tickFormatter={moneyTick} />
            <Tooltip {...TOOLTIP_STYLE} formatter={moneyTooltip} />
            <Area
              type="monotone"
              dataKey="omzet"
              name="Omzet"
              stroke={COLORS.omzet}
              fill={COLORS.omzet}
              fillOpacity={0.15}
              strokeWidth={2}
            />
            <Area
              type="monotone"
              dataKey="pengeluaran"
              name="Pengeluaran"
              stroke={COLORS.pengeluaran}
              fill={COLORS.pengeluaran}
              fillOpacity={0.1}
              strokeWidth={2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </ChartFrame>

      <ChartFrame
        title="Arus kas bersih"
        hint="omzet dikurangi pengeluaran"
        label="Grafik arus kas bersih"
        className="rounded-2xl"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={buckets} margin={PHONE_CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={geo.tick} minTickGap={24} />
            <YAxis tick={geo.tick} width={geo.yWidth} tickFormatter={moneyTick} />
            <Tooltip {...TOOLTIP_STYLE} formatter={moneyTooltip} />
            <Bar dataKey="net" name="Bersih" radius={RADIUS_TOP} shape={NetBar} />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
    </div>
  );
}
