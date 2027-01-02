import { useEffect, useMemo } from "react";
import { hourOf } from "~/lib/date";
import type { Record as RecordModel, RecordLineName } from "~/services/record";
import { matchesMethod } from "../method-filter";
import { useMode } from "../use-mode";
import { useMethodFilter } from "../use-method";
import { useQuery } from "../use-query";
import { useRecordSearch } from "../use-search";
import { sortRecords } from "../sort";
import { useOrder } from "../use-order";
import { List } from "./List";
import { recordsTotal } from "./total";

export function Records({
  records,
  lineNames,
  attention,
  hour = null,
  onVisibleIds,
}: {
  records: RecordModel[];
  lineNames: RecordLineName[];
  attention?: ReadonlyMap<string, { unclassified: number; stale: number }>;
  hour?: number | null;
  /** Reports the visible, filtered, sorted record ids (classifier walk follows these). */
  onVisibleIds?: (ids: string[]) => void;
}) {
  const [mode] = useMode();
  const { selection } = useMethodFilter();
  const [query] = useQuery();
  const [{ order, sort }] = useOrder();
  // The query searches the day's listing and extra names in memory; the two
  // controls below narrow the matched records without disturbing its ranking.
  const matched = useRecordSearch(records, lineNames, query);
  const filtered = useMemo(
    () =>
      matched.filter(
        (record) =>
          record.mode === mode &&
          matchesMethod(record, selection) &&
          (hour === null || hourOf(record.date) === hour),
      ),
    [matched, mode, selection, hour],
  );
  const sorted = useMemo(
    () => sortRecords(filtered, order, sort),
    [filtered, order, sort],
  );
  useEffect(() => {
    onVisibleIds?.(sorted.map((record) => record.id));
  }, [sorted, onVisibleIds]);
  // The footer adds up what the list actually shows — the filtered methods only,
  // change taken off the tender that handed it back — so the figure under the
  // column is the column's own sum. See `total.ts`.
  const total = useMemo(() => recordsTotal(filtered, selection), [filtered, selection]);

  return (
    <div className="flex flex-col gap-1 overflow-hidden h-full">
      <div className="flex-1 min-h-0 overflow-hidden">
        <div className="h-full overflow-hidden">
          <List records={filtered} selection={selection} attention={attention} />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 py-2 border-t mt-auto">
        <p>Total</p>
        <p>: Rp{total.toLocaleString("id-ID")}</p>
      </div>
    </div>
  );
}
