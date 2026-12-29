import { useMemo } from "react";
import type { Record as RecordModel, RecordLineName } from "~/services/record";
import { matchesMethod } from "../method-filter";
import { useMode } from "../use-mode";
import { useMethodFilter } from "../use-method";
import { useQuery } from "../use-query";
import { useRecordSearch } from "../use-search";
import { List } from "./List";
import { recordsTotal } from "./total";

export function Records({
  records,
  lineNames,
}: {
  records: RecordModel[];
  lineNames: RecordLineName[];
}) {
  const [mode] = useMode();
  const { selection } = useMethodFilter();
  const [query] = useQuery();
  // The query searches the day's listing and extra names in memory; the two
  // controls below narrow the matched records without disturbing its ranking.
  const matched = useRecordSearch(records, lineNames, query);
  const filtered = useMemo(
    () => matched.filter((record) => record.mode === mode && matchesMethod(record, selection)),
    [matched, mode, selection],
  );
  // The footer adds up what the list actually shows — the filtered methods only,
  // change taken off the tender that handed it back — so the figure under the
  // column is the column's own sum. See `total.ts`.
  const total = useMemo(() => recordsTotal(filtered, selection), [filtered, selection]);

  return (
    <div className="flex flex-col gap-1 overflow-hidden h-full">
      <div className="flex-1 min-h-0 overflow-hidden">
        <div className="h-full overflow-hidden">
          <List records={filtered} selection={selection} />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 py-2 border-t mt-auto">
        <p>Total</p>
        <p>: Rp{total.toLocaleString("id-ID")}</p>
      </div>
    </div>
  );
}
