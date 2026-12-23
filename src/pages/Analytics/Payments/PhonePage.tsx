import { Effect, Stream } from "effect";
import { Link } from "~/services/route/react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Loader, useQuery } from "~/components/Loader";
import { METHOD_NAMES } from "~/lib/constants";
import { service } from "~/services";
import type { DailyStat, PaymentStat } from "~/services/analytics";
import type { DebtRecord } from "~/services/record";
import { useRange } from "../use-range";
import { ChartEmpty, ChartFrame, TOOLTIP_STYLE, chartColor, money } from "../z-Chart";
import {
  PhoneAnalyticsBoundary,
  PhoneAnalyticsLoading,
  PhoneStat,
  PhoneStatGrid,
} from "../phone-parts";

function paymentTooltip(value: unknown, name: unknown): [string, string] {
  const key = String(name ?? "");
  const label = (METHOD_NAMES as Record<string, string>)[key];
  return [money(Number(value)), label ?? key];
}

/** Phone Pembayaran: 2x2 KPIs, composition and paid/credit split. */
export default function PhonePaymentsPage() {
  const { from, to } = useRange();
  const res = useQuery(
    () =>
      Stream.fromEffect(
        Effect.all([
          service.analytics.get.payments(from, to),
          service.analytics.get.daily(from, to),
          service.record.get.debt(),
        ]),
      ),
    [from, to],
  );

  return (
    <PhoneAnalyticsBoundary>
      <Loader res={res} fallback={<PhoneAnalyticsLoading />}>
        {({ data }) => <Body payments={data[0]} daily={data[1]} debt={data[2]} />}
      </Loader>
    </PhoneAnalyticsBoundary>
  );
}

function Body({
  payments,
  daily,
  debt,
}: {
  payments: PaymentStat[];
  daily: DailyStat[];
  debt: DebtRecord[];
}) {
  const incoming = daily.filter((row) => row.mode === "incoming");
  const omzet = incoming.reduce((sum, row) => sum + row.total, 0);
  const unpaid = incoming.reduce((sum, row) => sum + row.unpaid, 0);
  const paid = omzet - unpaid;
  const received = payments.reduce((sum, row) => sum + row.total, 0);
  const outstanding = debt.reduce((sum, row) => sum + row.total, 0);
  const paidShare = omzet > 0 ? Math.round((paid / omzet) * 100) : 0;
  const maxTotal = Math.max(1, ...payments.map((row) => row.total));

  return (
    <div className="flex flex-col gap-3">
      <PhoneStatGrid>
        <PhoneStat label="Diterima" value={money(received)} hint="dari semua metode" />
        <PhoneStat
          label="Lunas"
          value={money(paid)}
          hint={`${paidShare}% dari omzet`}
          tone="text-emerald-600 dark:text-emerald-400"
        />
        <PhoneStat
          label="Kredit"
          value={money(unpaid)}
          hint={unpaid > 0 ? "belum dibayar pada periode ini" : "tidak ada kredit"}
          tone={unpaid > 0 ? "text-destructive" : undefined}
          hintTone={unpaid > 0 ? "text-destructive" : undefined}
        />
        <PhoneStat
          label="Utang berjalan"
          value={money(outstanding)}
          hint={`${debt.length} catatan · semua waktu`}
          tone={outstanding > 0 ? "text-destructive" : undefined}
        />
      </PhoneStatGrid>

      {payments.length === 0 ? (
        <ChartFrame title="Komposisi pembayaran" className="rounded-2xl">
          <ChartEmpty>Belum ada pembayaran pada periode ini.</ChartEmpty>
        </ChartFrame>
      ) : (
        <section
          aria-label="Komposisi pembayaran"
          className="flex flex-col gap-3 rounded-2xl border bg-card p-3"
        >
          <div className="flex flex-col">
            <h2 className="text-sm font-semibold">Komposisi pembayaran</h2>
            <p className="text-xs text-muted-foreground">
              Uang yang benar-benar diterima, per jenis metode
            </p>
          </div>
          <div className="h-40 w-full" role="img" aria-label="Grafik komposisi pembayaran">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip {...TOOLTIP_STYLE} formatter={paymentTooltip} />
                <Pie
                  data={payments}
                  dataKey="total"
                  nameKey="kind"
                  innerRadius="55%"
                  outerRadius="85%"
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {payments.map((row, index) => (
                    <Cell key={row.kind} fill={chartColor(index)} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="flex flex-col gap-3">
            {payments.map((row, index) => (
              <li key={row.kind} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: chartColor(index) }}
                    />
                    <span className="truncate text-sm">{METHOD_NAMES[row.kind]}</span>
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">{row.count}×</span>
                    <span className="text-sm font-semibold tabular-nums">{money(row.total)}</span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(4, (row.total / maxTotal) * 100)}%`,
                      background: chartColor(index),
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
        <h2 className="text-sm font-semibold">Lunas vs kredit</h2>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-emerald-500"
            style={{ width: `${paidShare}%` }}
            aria-hidden="true"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">
            Lunas {money(paid)} ({paidShare}%)
          </span>
          <span className={unpaid > 0 ? "text-destructive" : "text-muted-foreground"}>
            Kredit {money(unpaid)} ({omzet > 0 ? 100 - paidShare : 0}%)
          </span>
        </div>
        {outstanding > 0 ? (
          <Link
            to="/debt"
            behavior="push"
            className="flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Lihat {debt.length} catatan utang berjalan →
          </Link>
        ) : null}
      </section>
    </div>
  );
}
