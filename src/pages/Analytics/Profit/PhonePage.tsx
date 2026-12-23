import { useMemo, useState } from "react";
import { Effect, Stream } from "effect";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronDown, ChevronUp, TrendingUp } from "lucide-react";
import { Loader, useQuery } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { InputCurrency } from "~/components/ui/input-currency";
import { InputPercent } from "~/components/ui/input-percent";
import { service } from "~/services";
import type { DailyStat, MarginEstimate, MarginStat } from "~/services/analytics";
import { bucketise } from "../util-bucket";
import { useRange, type Interval } from "../use-range";
import {
  ChartEmpty,
  ChartFrame,
  COLORS,
  RADIUS_BOTTOM,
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
  PhoneStat,
  PhoneStatGrid,
} from "../phone-parts";
import { useMarginEstimate } from "./use-estimate";

type MarginBarProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radius?: number | [number, number, number, number];
  payload?: { margin?: number };
};

function MarginBar(props: MarginBarProps) {
  const negative = (props.payload?.margin ?? 0) < 0;
  return (
    <Rectangle
      {...props}
      fill={negative ? COLORS.pengeluaran : COLORS.laba}
      radius={negative ? RADIUS_BOTTOM : RADIUS_TOP}
    />
  );
}

/** Phone Laba: 2x2 KPIs, margin chart, compact estimate controls. */
export default function PhoneProfitPage() {
  const { from, to, interval } = useRange();
  const { estimate, settled, pending, error, change } = useMarginEstimate();
  const res = useQuery(
    () =>
      Stream.fromEffect(
        Effect.all([
          service.analytics.get.margins(from, to, settled),
          service.analytics.get.daily(from, to),
        ]),
      ),
    [from, to, settled.percent, settled.raw],
  );

  return (
    <PhoneAnalyticsBoundary>
      <Loader res={res} fallback={<PhoneAnalyticsLoading />}>
        {({ data }) => (
          <Body
            margins={data[0]}
            daily={data[1]}
            from={from}
            to={to}
            interval={interval}
            estimate={estimate}
            pending={pending}
            error={error}
            change={change}
          />
        )}
      </Loader>
    </PhoneAnalyticsBoundary>
  );
}

function Body({
  margins,
  daily,
  from,
  to,
  interval,
  estimate,
  pending,
  error,
  change,
}: {
  margins: MarginStat[];
  daily: DailyStat[];
  from: number;
  to: number;
  interval: Interval;
  estimate: MarginEstimate;
  pending: boolean;
  error: { message: string } | null | undefined;
  change: (patch: Partial<MarginEstimate>) => void;
}) {
  const geo = PHONE_CHART_GEOMETRY;
  const buckets = useMemo(
    () => bucketise(daily, margins, from, to, interval),
    [daily, margins, from, to, interval],
  );
  const costed = margins.reduce((sum, row) => sum + row.costed, 0);
  const estimated = margins.reduce((sum, row) => sum + row.estimated, 0);
  const margin = margins.reduce((sum, row) => sum + row.margin + row.estimatedMargin, 0);
  const omzet = daily
    .filter((row) => row.mode === "incoming")
    .reduce((sum, row) => sum + row.total, 0);
  const ratio = omzet > 0 ? Math.round((margin / omzet) * 100) : null;
  const unit = interval === "day" ? "hari" : interval === "week" ? "minggu" : "bulan";

  const estimateCard = (
    <PhoneEstimateCard
      estimate={estimate}
      pending={pending}
      error={error}
      change={change}
    />
  );

  if (costed === 0 && estimated === 0) {
    return (
      <div className="flex flex-col gap-3">
        <PhoneStatGrid>
          <PhoneStat label="Laba kotor" value="—" hint="belum ada penjualan pada periode ini" />
        </PhoneStatGrid>
        <ChartFrame title="Laba kotor" className="rounded-2xl">
          <ChartEmpty>
            <span className="flex flex-col items-center gap-2">
              <TrendingUp aria-hidden="true" className="size-6" />
              Tidak ada penjualan pada periode ini, jadi belum ada laba untuk dihitung.
            </span>
          </ChartEmpty>
        </ChartFrame>
        {estimateCard}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <PhoneStatGrid>
        <PhoneStat
          label="Laba kotor"
          value={money(margin)}
          hint={`${costed} bermodal · ${estimated} ditaksir`}
          tone="text-emerald-600 dark:text-emerald-400"
        />
        <PhoneStat
          label="Rasio laba"
          value={ratio === null ? "—" : `${ratio}%`}
          hint="laba kotor ÷ omzet"
        />
        <PhoneStat label="Omzet" value={money(omzet)} hint="pembanding rasio" />
        <PhoneStat label="Baris" value={String(costed)} hint={`bermodal · ${estimated} ditaksir`} />
      </PhoneStatGrid>

      <ChartFrame
        title="Laba kotor"
        hint={`Per ${unit}: modal tercatat + taksiran`}
        label="Grafik laba kotor"
        className="rounded-2xl"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={buckets} margin={PHONE_CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={geo.tick} minTickGap={24} />
            <YAxis tick={geo.tick} width={geo.yWidth} tickFormatter={moneyTick} />
            <Tooltip {...TOOLTIP_STYLE} formatter={moneyTooltip} />
            <Bar
              dataKey="margin"
              fill="var(--color-popover-foreground)"
              name="Laba kotor"
              shape={MarginBar}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>

      <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Laba dihitung dari harga jual dikurangi modal barang pada baris yang menyimpan modal. Baris
        yang modalnya tidak tercatat ditaksir {estimate.percent}% dari total barisnya, paling banyak{" "}
        {money(estimate.raw)} per baris.
      </p>

      {estimateCard}
    </div>
  );
}

function PhoneEstimateCard({
  estimate,
  pending,
  error,
  change,
}: {
  estimate: MarginEstimate;
  pending: boolean;
  error: { message: string } | null | undefined;
  change: (patch: Partial<MarginEstimate>) => void;
}) {
  const [open, setOpen] = useState(false);
  const crossing = estimate.percent > 0 ? estimate.raw / (estimate.percent / 100) : null;
  return (
    <section
      aria-label="Penaksiran laba"
      className="flex flex-col gap-3 rounded-2xl border bg-card p-3"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-11 items-center justify-between gap-2 text-left"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-sm font-semibold">
            Penaksiran laba
            <Spinner when={pending} />
          </span>
          <span className="text-xs text-muted-foreground">
            Taksir {estimate.percent}% dari total, maks {money(estimate.raw)}/baris
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
          {open ? "Tutup" : "Ubah"}
          {open ? (
            <ChevronUp aria-hidden="true" className="size-4" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-4" />
          )}
        </span>
      </button>

      {open ? (
        <div className="flex flex-col gap-3 border-t pt-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Persentase</span>
            <span className="flex h-11 w-full items-center rounded-xl border border-border bg-background px-3">
              <InputPercent
                aria-label="Persentase taksiran laba"
                min={0}
                max={100}
                value={estimate.percent}
                onValueChange={(percent) => change({ percent })}
              />
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Batas per baris</span>
            <span className="flex h-11 w-full items-center rounded-xl border border-border bg-background px-3">
              <InputCurrency
                aria-label="Batas taksiran laba per baris"
                placeholder="0"
                value={estimate.raw}
                onValueChange={(raw) => change({ raw })}
              />
            </span>
          </label>
          <p className="text-xs text-muted-foreground">
            Tiap baris ditaksir {estimate.percent}% dari totalnya, paling banyak{" "}
            {money(estimate.raw)}.
            {crossing === null
              ? " Tanpa persentase, taksiran hanya sebatas itu."
              : ` Batas berlaku untuk baris di atas ${money(crossing)}.`}
          </p>
          <TextError>{error?.message ?? null}</TextError>
        </div>
      ) : null}
    </section>
  );
}
