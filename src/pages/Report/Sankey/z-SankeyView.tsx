import { useEffect, useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { Link } from "~/services/route/react";
import type { FlowBucket, ReportTotals } from "~/services/report";
import type { RecordMode } from "~/services/record";
import { labelOf } from "~/services/report/period";
import { cn } from "~/lib/utils";
import { pageData, type FlowSnapshot, type ReportSnapshot } from "../data";
import { PaneSkeleton } from "../z-Loading";
import { ReportErrorFallback } from "../z-Error";
import { MODE_COLOR } from "./colors";
import { Sankey } from "./z-Sankey";
import { Distribution } from "./z-Distribution";

const MODE_LABEL: Record<RecordMode, string> = {
  incoming: "Masuk",
  outcoming: "Keluar",
};

/**
 * The report's default face: a Sankey of directions to categories, and the time
 * distribution that opens when a direction is clicked.
 *
 * Every bar in that last panel links straight into the classifier for its
 * day/hour.
 */
export function SankeyView() {
  return (
    <pageData.Gate
      keys={["report", "flows"]}
      pulse={<SankeySkeleton />}
      error={(error) => <ReportErrorFallback error={error} />}
    >
      {({ report, flows }) => <Body report={report} flows={flows} />}
    </pageData.Gate>
  );
}

function Body({ report, flows }: { report: ReportSnapshot; flows: FlowSnapshot }) {
  const [expanded, setExpanded] = useState<RecordMode | null>(null);
  const { totals, range, days, kind } = report;
  const rangeLabel = labelOf(kind, range);

  useEffect(() => {
    setExpanded(null);
  }, [range.start, range.end]);

  const incomplete = totals.unclassified + totals.stale;
  const firstIncomplete = days.find(
    (row) => row.unclassified > 0 || row.stale > 0,
  );
  const firstIncompleteDay = firstIncomplete?.day ?? range.start;

  function toggle(mode: RecordMode) {
    setExpanded((current) => (current === mode ? null : mode));
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto px-1 pb-2">
      {incomplete > 0 ? (
        <div className="flex shrink-0 items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {totals.unclassified > 0
                ? `${totals.unclassified} baris belum diklasifikasi.`
                : null}
              {totals.unclassified > 0 && totals.stale > 0 ? " " : null}
              {totals.stale > 0
                ? `${totals.stale} baris berubah setelah diklasifikasi.`
                : null}
            </p>
            <Link
              to={`/report/classification?time=${firstIncompleteDay}`}
              behavior="push"
              className="mt-0.5 inline-block text-xs font-semibold underline underline-offset-4"
            >
              Buka klasifikasi
            </Link>
          </div>
        </div>
      ) : null}

      <section className="flex shrink-0 flex-col gap-2 rounded-xl border bg-card p-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-bold">Alur kategori</h2>
            <p className="text-xs text-muted-foreground">
              {rangeLabel} · klik Masuk atau Keluar untuk melihat distribusinya.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {(["incoming", "outcoming"] as const).map((mode) => {
              const active = expanded === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(mode)}
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: MODE_COLOR[mode] }}
                  />
                  {MODE_LABEL[mode]}
                  {active ? (
                    <ChevronUp className="size-4" />
                  ) : (
                    <ChevronDown className="size-4" />
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {hasFlows(totals) ? (
          <Sankey totals={totals} expanded={expanded} onToggleMode={toggle} />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 py-14 text-center">
            <p className="text-base font-semibold">Belum ada alur</p>
            <p className="text-sm text-muted-foreground">
              Belum ada kategori yang terpakai pada {rangeLabel}.
            </p>
          </div>
        )}
      </section>

      {expanded !== null ? (
        <Distribution
          key={`${flows.grain}:${expanded}:${range.start}`}
          mode={expanded}
          grain={flows.grain}
          buckets={bucketsOfMode(flows, expanded)}
          range={range}
        />
      ) : null}
    </div>
  );
}

function hasFlows(totals: ReportTotals): boolean {
  return (
    totals.categories.some((row) => row.total > 0) ||
    totals.incomingRounding > 0 ||
    totals.outcomingRounding > 0
  );
}

function bucketsOfMode(flows: FlowSnapshot, mode: RecordMode): FlowBucket[] {
  return mode === "incoming" ? flows.incoming : flows.outcoming;
}

export function SankeySkeleton() {
  return <PaneSkeleton />;
}

