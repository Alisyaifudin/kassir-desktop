import { useState } from "react";
import { Loader } from "~/components/Loader";
import { Skeleton } from "~/components/ui/skeleton";
import { PhoneDateRange } from "~/phone/ui/PhoneDateRange";
import { rupiah } from "~/components/cart/util-rupiah";
import { cn } from "~/lib/utils";
import { PhoneSegmented } from "../../../phone/ui";
import { useId } from "../../use-id";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { ListingChart, ProfitChart, QtyChart, RevenueChart, StockChart } from "../z-Charts";
import {
  aggregate,
  byListing,
  stockSeries,
  totals,
  usePerformance,
  usePerformanceRange,
  type Bin,
  type Interval,
  type ListingAggregate,
} from "../use-performance";

const INTERVALS: { value: Interval; label: string }[] = [
  { value: "day", label: "Hari" },
  { value: "week", label: "Minggu" },
  { value: "month", label: "Bulan" },
];

type Metric = "qty" | "revenue" | "profit" | "stock" | "listing";

const METRICS: { value: Metric; label: string }[] = [
  { value: "qty", label: "Qty" },
  { value: "revenue", label: "Omzet" },
  { value: "profit", label: "Laba" },
  { value: "stock", label: "Stok" },
  { value: "listing", label: "Listing" },
];

export function PhonePerformancePage() {
  const id = useId();
  const { from, to, interval, setRange, setInterval } = usePerformanceRange();
  const res = usePerformance(id, from, to);
  const [metric, setMetric] = useState<Metric>("qty");
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `product:${id}:performance`));

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div className="flex flex-col gap-3 pb-2">
          <PhoneDateRange
            range={[from, to]}
            setRange={setRange}
            className="min-h-11 rounded-xl bg-card"
          />
          <PhoneSegmented
            value={interval}
            options={INTERVALS}
            onChange={setInterval}
            ariaLabel="Interval"
          />

          <Loader res={res} fallback={<Loading />}>
            {({ data }) => {
              const bins = aggregate(data.sales, from, to, interval);
              const listing = byListing(data.sales);
              const stock = stockSeries(data, from, to, interval);
              const total = totals(data);
              return (
                <>
                  <PhoneSummary totals={total} />
                  <div className="phone-scroll-x phone-fade-x flex items-center gap-2">
                    {METRICS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={metric === item.value}
                        onClick={() => setMetric(item.value)}
                        className={cn(
                          "min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors",
                          metric === item.value
                            ? "border-transparent bg-foreground text-background"
                            : "bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <PhoneChart
                    metric={metric}
                    bins={bins}
                    stock={stock}
                    listing={listing}
                  />
                </>
              );
            }}
          </Loader>
        </div>
      </div>
    </div>
  );
}

function PhoneSummary({
  totals,
}: {
  totals: { qty: number; revenue: number; profit: number; margin: number };
}) {
  const margin = totals.margin.toFixed(1).replace(".", ",");
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <SummaryCard label="Terjual" value={`${totals.qty.toLocaleString("id-ID")} pcs`} hint="total qty" />
      <SummaryCard label="Omzet" value={rupiah(totals.revenue)} hint="penjualan bruto" />
      <SummaryCard
        label="Laba"
        value={rupiah(totals.profit)}
        hint="setelah modal"
        accent={totals.profit < 0}
      />
      <SummaryCard
        label="Margin"
        value={`${margin}%`}
        hint="laba / omzet"
        accent={totals.margin < 0}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl border bg-card p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "break-words text-base font-semibold tabular-nums",
          accent && "text-destructive",
        )}
      >
        {value}
      </span>
      <span className="text-[11px] text-muted-foreground">{hint}</span>
    </div>
  );
}

function PhoneChart({
  metric,
  bins,
  stock,
  listing,
}: {
  metric: Metric;
  bins: Bin[];
  stock: { label: string; value: number }[];
  listing: ListingAggregate[];
}) {
  switch (metric) {
    case "qty":
      return <QtyChart data={bins} />;
    case "revenue":
      return <RevenueChart data={bins} />;
    case "profit":
      return <ProfitChart data={bins} />;
    case "stock":
      return <StockChart data={stock} />;
    case "listing":
      return listing.length > 0 ? (
        <ListingChart data={listing} />
      ) : (
        <div className="rounded-2xl border bg-card p-4 text-center text-sm text-muted-foreground">
          Belum ada penjualan per listing pada rentang ini.
        </div>
      );
  }
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat performa">
      <div className="grid grid-cols-2 gap-2.5">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-20 w-full rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-11 w-full rounded-full" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}
