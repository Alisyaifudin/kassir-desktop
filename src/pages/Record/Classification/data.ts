import { Stream } from "effect";
import { createPageData } from "~/components/page-data";
import { service } from "~/services";
import type {
  DayProgress,
  DayRecord,
  ReportCategory,
  ReportDay,
  ReportError,
} from "~/services/report";
import type { RecordError } from "~/services/record";

/**
 * The classification screen's reads: the day's rail, how much of it is left, and
 * the category list every cell offers.
 *
 * Kept apart from the report screen's registry on purpose. Classification works a
 * single day at a time and is the only screen that writes; the report reads a
 * period and never classifies. Sharing one provider made the report wait for the
 * day's records and the classifier re-read whenever the report's period moved.
 */
export type ClassificationPageError = ReportError | RecordError;

type ClassificationPageData = {
  /** The day's rail, and whether a day report exists. */
  day: ReportDay;
  /** What is left to classify in the day. */
  progress: DayProgress;
  categories: ReportCategory[];
};

// Cached per day (`deps`): returning to a day paints the answer you left, and
// the revision replay re-reads it so an edit elsewhere still lands.
export const pageData = createPageData<ClassificationPageData, ClassificationPageError>("ReportClassificationPage", { cache: true });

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

export function classificationSources(day: { start: number; end: number }) {
  const revs = revisions();
  return {
    day: revs.pipe(Stream.mapEffect(() => service.report.get.day(day.start, day.end))),
    progress: revs.pipe(Stream.mapEffect(() => service.report.get.progress(day.start, day.end))),
    // `categories` is on the revision too, and that is load-bearing: adding one
    // from a cell bumps the revision, and a list read once at mount would hand
    // every picker a set of options that does not contain the category the
    // operator just made — which the combobox then renders as its raw id.
    categories: revs.pipe(Stream.mapEffect(() => service.report.get.categories())),
  };
}

/**
 * "Buat laporan" — opens a day and seeds the goods defaults.
 *
 * A mutation source rather than a call site, so the button that fires it is the
 * only place that knows about pending and failure.
 */
export function startDay(start: number, end: number) {
  return service.report.set.startDay(start, end);
}

export type RecordAttention = { unclassified: number; stale: number };

export function attentionOf(records: readonly DayRecord[]): Map<string, RecordAttention> {
  return new Map(
    records.map((record) => [
      record.id,
      { unclassified: record.unclassified, stale: record.stale },
    ]),
  );
}

export type { ReportError };
