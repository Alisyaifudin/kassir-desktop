import type { DayRecord } from "~/services/report";

/** A record still needs a human: an unclassified line, or one whose record moved. */
export function needsClassification(record: DayRecord): boolean {
  return record.unclassified > 0 || record.stale > 0;
}

/**
 * The nearest record in `direction` that still needs classification, skipping
 * finished records. `null` when there is none before the edge of the day.
 */
export function incompleteNeighbor(
  records: readonly DayRecord[],
  currentId: string,
  direction: -1 | 1,
): DayRecord | null {
  const start = records.findIndex((record) => record.id === currentId);
  if (start === -1) return null;
  for (
    let index = start + direction;
    index >= 0 && index < records.length;
    index += direction
  ) {
    const candidate = records[index];
    if (candidate !== undefined && needsClassification(candidate)) return candidate;
  }
  return null;
}
