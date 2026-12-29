import { Effect, Stream } from "effect";
import { createPageData } from "~/components/page-data";
import { service } from "~/services";
import type {
  Record as RecordModel,
  RecordError,
  RecordLineName,
} from "~/services/record";

/**
 * One local day of records plus the listing and extra names each carries. The
 * header's `query` is filtered against the in-memory index built from this
 * snapshot, so typing never re-queries SQL.
 *
 * The day is a dependency, not a key: when it changes the previous day stays on
 * screen, flagged `refetching`, until the new one arrives — which is what the
 * header's `busy` state is built on.
 */
export type RecordsData = {
  records: RecordModel[];
  lineNames: RecordLineName[];
};

// Cached per day (`deps`): the day list comes back instantly, and the revision
// replay re-reads it so an edit elsewhere still lands.
export const pageData = createPageData<{ records: RecordsData }, RecordError>("RecordsPage", {
  cache: true,
});

/** Live on the record revision, so a commit re-reads the day it belongs to. */
export function recordsSource(
  start: number,
  end: number,
): Stream.Stream<RecordsData, RecordError> {
  return service.record.get.revision.pipe(
    Stream.mapEffect(() =>
      Effect.gen(function* () {
        const records = yield* service.record.get.byRange(start, end);
        const lineNames = yield* service.record.get.lineNames(start, end);
        return { records, lineNames };
      }),
    ),
  );
}
