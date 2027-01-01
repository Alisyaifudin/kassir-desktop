import { useMemo, useState } from "react";
import { formatDate, formatTime, hourOf } from "~/lib/date";
import { cn } from "~/lib/utils";
import { useNavigate } from "~/services/route/react";
import type { FlowBucket, FlowGrain } from "~/services/report";
import type { RecordMode } from "~/services/record";
import { bucketsOf, rangeOf } from "~/services/report/period";
import { fullRupiah, MODE_COLOR } from "./colors";

const MODE_LABEL: Record<RecordMode, string> = {
  incoming: "Masuk",
  outcoming: "Keluar",
};

function binLabel(at: number, grain: FlowGrain): string {
  if (grain === "hour") return formatTime(at);
  return formatDate(at, "short").slice(0, 5);
}

function binAria(at: number, grain: FlowGrain): string {
  if (grain === "hour") {
    return `Buka klasifikasi ${formatDate(at, "long")} jam ${hourOf(at)
      .toString()
      .padStart(2, "0")}:00`;
  }
  return `Buka klasifikasi ${formatDate(at, "long")}`;
}

/**
 * One direction's money over time, with every bucket present — a quiet day is a
 * gap at zero, not a missing bar.
 *
 * Every bar is a link into classification for that day (and hour, when the report
 * is a single day), which is the point of the expansion: the chart says *when*
 * the money moved, one click shows *which records* made it.
 */
export function Distribution({
  mode,
  grain,
  buckets,
  range,
}: {
  mode: RecordMode;
  grain: FlowGrain;
  buckets: FlowBucket[];
  range: { start: number; end: number };
}) {
  const navigate = useNavigate();
  const [hovered, setHovered] = useState<number | null>(null);
  const color = MODE_COLOR[mode];

  const bins = useMemo(() => {
    const byAt = new Map(buckets.map((bucket) => [bucket.at, bucket] as const));
    return bucketsOf(range, grain).map((at) => {
      const found = byAt.get(at);
      return {
        at,
        total: found?.total ?? 0,
        records: found?.records ?? 0,
      };
    });
  }, [buckets, range, grain]);

  const max = Math.max(...bins.map((bin) => bin.total), 1);
  const sum = bins.reduce((total, bin) => total + bin.total, 0);
  const active = hovered === null ? null : bins[hovered];
  const labelStep = Math.max(1, Math.ceil(bins.length / 8));

  function open(at: number) {
    if (grain === "hour") {
      const day = rangeOf("day", at).start;
      const params = new URLSearchParams({
        time: day.toString(),
        hour: hourOf(at).toString(),
      });
      navigate(`/report/classification?${params.toString()}`, { behavior: "push" });
      return;
    }
    navigate(`/report/classification?time=${at}`, { behavior: "push" });
  }

  return (
    <section
      className="flex flex-col gap-2 rounded-xl border bg-card p-3"
      aria-label={`Distribusi ${MODE_LABEL[mode]} per ${grain === "hour" ? "jam" : "hari"}`}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-base font-bold">
            Distribusi {MODE_LABEL[mode]}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              per {grain === "hour" ? "jam" : "hari"}
            </span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Klik batang untuk membuka klasifikasi{" "}
            {grain === "hour" ? "pada jam itu" : "pada hari itu"}.
          </p>
        </div>
        <div className="text-right">
          {active === undefined || active === null ? (
            <p className="text-sm font-semibold tabular-nums">{fullRupiah(sum)}</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground tabular-nums">
                {binLabel(active.at, grain)}
                {grain === "hour" ? "" : ` · ${formatDate(active.at, "long")}`}
              </p>
              <p className="text-sm font-semibold tabular-nums">
                {fullRupiah(active.total)}
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  · {active.records} rekaman
                </span>
              </p>
            </>
          )}
        </div>
      </header>

      <div className="flex h-44 items-end gap-1 border-b border-border/60 px-0.5">
        {bins.map((bin, index) => {
          const percent = (bin.total / max) * 100;
          return (
            <button
              key={bin.at}
              type="button"
              aria-label={binAria(bin.at, grain)}
              title={`${binLabel(bin.at, grain)} · ${fullRupiah(bin.total)}`}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(index)}
              onBlur={() => setHovered(null)}
              onClick={() => open(bin.at)}
              className={cn(
                "group relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-sm outline-none",
                "focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              <span
                className="w-full rounded-t-sm transition-all duration-150 group-hover:opacity-80 group-focus-visible:opacity-80"
                style={{
                  height: bin.total > 0 ? `${Math.max(percent, 2)}%` : "0%",
                  backgroundColor: color,
                  minHeight: bin.total > 0 ? 3 : undefined,
                }}
              />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-full rounded-t-sm bg-foreground/5 opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          );
        })}
      </div>

      <div className="flex gap-1 px-0.5 text-[10px] text-muted-foreground">
        {bins.map((bin, index) => (
          <span key={bin.at} className="min-w-0 flex-1 text-center tabular-nums">
            {index % labelStep === 0 ? binLabel(bin.at, grain) : ""}
          </span>
        ))}
      </div>
    </section>
  );
}
