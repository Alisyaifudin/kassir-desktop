import { Effect, Stream } from "effect";
import { createPageData } from "~/components/page-data";
import { service } from "~/services";
import type {
  CategoryFlowBucket,
  FlowBucket,
  FlowGrain,
  PeriodDay,
  ReportError,
  ReportTotals,
} from "~/services/report";
import type { PeriodKind } from "~/services/report/period";
import type { RecordError } from "~/services/record";
import type { Info, InfoError } from "~/services/info";

/**
 * The report screen can fail with any of the three services it subscribes to:
 * the report read, the record revision (a sale changes the figures), or the shop
 * info printed in the document masthead.
 */
export type ReportPageError = ReportError | RecordError | InfoError;

/**
 * One coherent snapshot of the report body.
 *
 * The totals, the day rows, `started` and the shop info are derived from the same
 * range at the same moment, so they belong under one key: split into four keys
 * they arrive one at a time, and a viewer subscribed to all four can paint a
 * half-old, half-new report (and render a PDF from it) before the last one lands.
 */
export type ReportSnapshot = {
  kind: PeriodKind;
  range: { start: number; end: number };
  totals: ReportTotals;
  days: PeriodDay[];
  /** Whether a report row exists for this period (not just the day). */
  started: boolean;
  /** The shop, for the document masthead. */
  info: Info;
};

/** Both directions' time buckets for the Sankey's expansion panel. */
export type FlowSnapshot = {
  grain: FlowGrain;
  incoming: FlowBucket[];
  outcoming: FlowBucket[];
  byCategory: CategoryFlowBucket[];
};

/**
 * The report screen reads only the report — no day rail, no progress counter, no
 * categories. Classification has its own registry (`./Classification/data`), so
 * opening a report never waits for a single day's records.
 */
type ReportPageData = {
  /** The chosen period's report body, as one atomic snapshot. */
  report: ReportSnapshot;
  /** Hourly (day report) or daily (longer) money per direction. */
  flows: FlowSnapshot;
};

// Cached per range: returning to a period paints the answer you left, and the
// revision replay re-reads it so an edit elsewhere still lands.
export const pageData = createPageData<ReportPageData, ReportPageError>("ReportPage", {
  cache: true,
});

/**
 * Both revisions, so a write to *either* re-reads.
 *
 * A record edit and a classification bump different counters — the record service
 * owns the first (a sale changes what the report describes) and this one the
 * second (a category changes what it says). Watching one and not the other is a
 * screen that goes stale after half its own writes.
 */
function revisions() {
  return Stream.merge(service.report.get.revision, service.record.get.revision);
}

/** A day report expands to hourly bins; every longer period expands to days. */
export function flowGrainOf(kind: PeriodKind): FlowGrain {
  return kind === "day" ? "hour" : "day";
}

export function reportSources(
  range: { start: number; end: number },
  kind: PeriodKind,
) {
  const revs = revisions();
  const grain = flowGrainOf(kind);
  return {
    // One key, read with `Effect.all`: the viewer gets a complete report for a
    // range or nothing new at all, never a mix of two dates.
    report: revs.pipe(
      Stream.mapEffect(() =>
        Effect.all(
          {
            totals: service.report.get.totals(range.start, range.end),
            days: service.report.get.days(range.start, range.end),
            started: service.report.get.exists(kind, range.start),
            info: service.info.info(),
          },
          { concurrency: "unbounded" },
        ).pipe(Effect.map((values) => ({ kind, range, ...values }))),
      ),
    ),
    flows: revs.pipe(
      Stream.mapEffect(() =>
        Effect.all(
          {
            incoming: service.report.get.flow(range.start, range.end, "incoming", grain),
            outcoming: service.report.get.flow(range.start, range.end, "outcoming", grain),
            byCategory: service.report.get.categoryFlow(range.start, range.end, grain),
          },
          { concurrency: "unbounded" },
        ).pipe(Effect.map((values) => ({ grain, ...values }))),
      ),
    ),
  };
}

