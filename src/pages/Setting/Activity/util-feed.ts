import { Temporal } from "temporal-polyfill";
import { tz } from "~/lib/constants";
import { formatDate } from "~/lib/date";
import type { ActivityRow } from "~/services/activity";

/** How close two statements about the same entity must be to collapse. */
export const COALESCE_WINDOW_MS = 2000;

export type ActivityCard = {
  key: string;
  rows: ActivityRow[];
  /** Number of granular rows in this display card. */
  count: number;
  first: ActivityRow;
};

export type ActivityDayGroup = {
  key: string;
  label: string;
  cards: ActivityCard[];
};

/** Local calendar day key (`YYYY-MM-DD`) for an epoch. */
export function activityDayKey(at: number): string {
  const d = Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(tz);
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/** `Hari ini`, `Kemarin`, or the localized long date. */
export function activityDayLabel(at: number, now: number = Date.now()): string {
  const key = activityDayKey(at);
  const today = activityDayKey(now);
  if (key === today) return "Hari ini";
  const yesterday = Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(tz)
    .subtract({ days: 1 });
  const yKey = `${yesterday.year}-${String(yesterday.month).padStart(2, "0")}-${String(yesterday.day).padStart(2, "0")}`;
  if (key === yKey) return "Kemarin";
  return formatDate(at, "long");
}

function coalesceKey(row: ActivityRow): string | null {
  if (row.entity === null || row.entity === "" || row.entityId === null || row.entityId === "") {
    return null;
  }
  return `${row.actorId ?? ""}\u0000${row.actorName ?? ""}\u0000${row.entity}\u0000${row.entityId}`;
}

/**
 * Collapses consecutive rows about the same entity by the same actor within a
 * two-second burst into one display card. The database rows stay untouched:
 * the card holds every granular row, and "Muat lebih banyak" rows appended to
 * the same list coalesce with the previous page's tail automatically.
 */
export function coalesceRows(
  rows: ActivityRow[],
  windowMs: number = COALESCE_WINDOW_MS,
): ActivityCard[] {
  const cards: ActivityCard[] = [];
  for (const row of rows) {
    const key = coalesceKey(row);
    const last = cards[cards.length - 1];
    const canMerge =
      key !== null &&
      last !== undefined &&
      coalesceKey(last.first) === key &&
      last.first.at - row.at <= windowMs &&
      last.first.at >= row.at;
    if (canMerge) {
      last.rows.push(row);
      last.count = last.rows.length;
    } else {
      cards.push({ key: row.id, rows: [row], count: 1, first: row });
    }
  }
  return cards;
}

/** Newest-first rows grouped by local day and coalesced within each day. */
export function groupActivityFeed(
  rows: ActivityRow[],
  now: number = Date.now(),
): ActivityDayGroup[] {
  const order: string[] = [];
  const days = new Map<string, { label: string; rows: ActivityRow[] }>();
  for (const row of rows) {
    const key = activityDayKey(row.at);
    const existing = days.get(key);
    if (existing !== undefined) {
      existing.rows.push(row);
    } else {
      order.push(key);
      days.set(key, { label: activityDayLabel(row.at, now), rows: [row] });
    }
  }
  return order.map((key) => {
    const day = days.get(key);
    return {
      key,
      label: day?.label ?? key,
      cards: coalesceRows(day?.rows ?? []),
    };
  });
}

/** Appends a page without duplicating rows already on screen. */
export function appendRows(existing: ActivityRow[], next: ActivityRow[]): ActivityRow[] {
  const seen = new Set(existing.map((row) => row.id));
  const fresh = next.filter((row) => !seen.has(row.id));
  return [...existing, ...fresh];
}
