import { Temporal } from "temporal-polyfill";
import { tz } from "~/lib/constants";
import type { ActivityFilter, ActivityGroup } from "~/services/activity";

export type DatePreset = "today" | "7d" | "30d" | "all" | "custom";
export type OutcomeChoice = "all" | "ok" | "failed";
export type SourceChoice = "all" | "ui" | "system" | "sync";

export type ActivityFilterState = {
  search: string;
  preset: DatePreset;
  /** `YYYY-MM-DD`, local calendar day, used when `preset === "custom"`. */
  fromDate: string;
  /** `YYYY-MM-DD`, local calendar day, inclusive end. */
  toDate: string;
  /** Cashier ids; `null` is the system/sync/anonymous bucket. */
  actors: Array<string | null>;
  groups: ActivityGroup[];
  outcome: OutcomeChoice;
  source: SourceChoice;
};

export const DEFAULT_FILTER_STATE: ActivityFilterState = {
  search: "",
  preset: "all",
  fromDate: "",
  toDate: "",
  actors: [],
  groups: [],
  outcome: "all",
  source: "all",
};

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: "today", label: "Hari ini" },
  { id: "7d", label: "7 hari" },
  { id: "30d", label: "30 hari" },
  { id: "all", label: "Semua" },
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Local calendar day as `YYYY-MM-DD`. */
export function dateInputOf(ms: number): string {
  const date = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz);
  return `${date.year}-${pad2(date.month)}-${pad2(date.day)}`;
}

/** Local midnight of `ms` in epoch milliseconds. */
export function localDayStart(ms: number): number {
  return Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz).startOfDay()
    .epochMilliseconds;
}

/** Parses a `YYYY-MM-DD` local date to its midnight epoch, or null when malformed. */
export function parseDateInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  try {
    // PlainDate validates the calendar (e.g. 31 February) without leaking a throw.
    const plain = Temporal.PlainDate.from(
      { year, month, day },
      { overflow: "reject" },
    );
    return Temporal.ZonedDateTime.from({
      timeZone: tz,
      year: plain.year,
      month: plain.month,
      day: plain.day,
    }).startOfDay().epochMilliseconds;
  } catch {
    return null;
  }
}

/** `{ from, to }` (from inclusive, to exclusive) for a preset at a fixed local now. */
export function presetRange(
  preset: Exclude<DatePreset, "custom">,
  now: number,
): { from?: number; to?: number } {
  if (preset === "all") return {};
  const today = localDayStart(now);
  const tomorrow = Temporal.Instant.fromEpochMilliseconds(today)
    .toZonedDateTimeISO(tz)
    .add({ days: 1 }).epochMilliseconds;
  if (preset === "today") return { from: today, to: tomorrow };
  const days = preset === "7d" ? 6 : 29;
  const from = Temporal.Instant.fromEpochMilliseconds(today)
    .toZonedDateTimeISO(tz)
    .subtract({ days }).epochMilliseconds;
  return { from, to: tomorrow };
}

function customRange(
  fromDate: string,
  toDate: string,
): { from?: number; to?: number } {
  const range: { from?: number; to?: number } = {};
  const from = parseDateInput(fromDate);
  if (from !== null) range.from = from;
  const toStart = parseDateInput(toDate);
  if (toStart !== null) {
    // `to` is exclusive, so the chosen end day is included through its end.
    range.to = Temporal.Instant.fromEpochMilliseconds(toStart)
      .toZonedDateTimeISO(tz)
      .add({ days: 1 }).epochMilliseconds;
  }
  return range;
}

/** Maps the screen's filter state to the service's `ActivityFilter`. */
export function toActivityFilter(
  state: ActivityFilterState,
  now: number = Date.now(),
): ActivityFilter {
  const filter: ActivityFilter = {};
  const search = state.search.trim();
  if (search !== "") filter.search = search;

  const range =
    state.preset === "custom"
      ? customRange(state.fromDate, state.toDate)
      : presetRange(state.preset, now);
  if (range.from !== undefined) filter.from = range.from;
  if (range.to !== undefined) filter.to = range.to;

  if (state.actors.length > 0) filter.actors = state.actors;
  if (state.groups.length > 0) filter.groups = state.groups;
  if (state.outcome !== "all") filter.outcome = state.outcome;
  if (state.source !== "all") filter.source = state.source;
  return filter;
}

/** Whether any filter narrows the feed (used to show the reset button). */
export function isFilterActive(state: ActivityFilterState): boolean {
  return (
    state.search.trim() !== "" ||
    state.preset !== "all" ||
    state.fromDate !== "" ||
    state.toDate !== "" ||
    state.actors.length > 0 ||
    state.groups.length > 0 ||
    state.outcome !== "all" ||
    state.source !== "all"
  );
}
