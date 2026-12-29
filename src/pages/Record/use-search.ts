import { useMemo } from "react";
import type { Record as RecordModel, RecordLineName } from "~/services/record";
import { getRecordIndex, groupRecordLines, searchRecords } from "./day-search";

/**
 * The day's records narrowed and ranked by a query over their listing and extra
 * names. A blank query returns the records untouched; otherwise the hits decide
 * both which records stay and their order (relevance, like the POS search).
 */
export function useRecordSearch(
  records: RecordModel[],
  lineNames: RecordLineName[],
  query: string,
): RecordModel[] {
  const index = useMemo(() => getRecordIndex(groupRecordLines(lineNames)), [lineNames]);

  return useMemo(() => {
    const trimmed = query.trim();
    if (trimmed === "") return records;
    const byId = new Map(records.map((record) => [record.id, record]));
    const matched: RecordModel[] = [];
    for (const hit of searchRecords(index, trimmed)) {
      const record = byId.get(hit.id);
      if (record !== undefined) matched.push(record);
    }
    return matched;
  }, [records, index, query]);
}
