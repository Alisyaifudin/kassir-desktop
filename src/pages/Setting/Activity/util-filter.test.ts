import { describe, expect, test } from "bun:test";
import { Temporal } from "temporal-polyfill";
import { tz } from "~/lib/constants";
import {
  DEFAULT_FILTER_STATE,
  dateInputOf,
  isFilterActive,
  localDayStart,
  parseDateInput,
  presetRange,
  toActivityFilter,
  type ActivityFilterState,
} from "./util-filter";

function localMs(year: number, month: number, day: number, hour = 10, minute = 0): number {
  return Temporal.ZonedDateTime.from({
    timeZone: tz,
    year,
    month,
    day,
    hour,
    minute,
  }).epochMilliseconds;
}

const NOW = localMs(2026, 10, 26, 14, 30);

describe("date helpers", () => {
  test("dateInputOf and parseDateInput round-trip a local day", () => {
    expect(dateInputOf(NOW)).toBe("2026-10-26");
    const start = parseDateInput("2026-10-26");
    expect(start).toBe(localDayStart(NOW));
  });

  test("malformed and impossible dates are rejected", () => {
    expect(parseDateInput("")).toBeNull();
    expect(parseDateInput("26-10-2026")).toBeNull();
    expect(parseDateInput("2026-02-31")).toBeNull();
    expect(parseDateInput("2026-13-01")).toBeNull();
  });
});

describe("presetRange", () => {
  test("today covers the local day", () => {
    const range = presetRange("today", NOW);
    expect(range.from).toBe(localMs(2026, 10, 26, 0, 0));
    expect(range.to).toBe(localMs(2026, 10, 27, 0, 0));
  });

  test("7 and 30 days include today", () => {
    expect(presetRange("7d", NOW).from).toBe(localMs(2026, 10, 20, 0, 0));
    expect(presetRange("30d", NOW).from).toBe(localMs(2026, 9, 27, 0, 0));
  });

  test("all has no bounds", () => {
    expect(presetRange("all", NOW)).toEqual({});
  });
});

describe("toActivityFilter", () => {
  test("the default state maps to an empty filter", () => {
    expect(toActivityFilter(DEFAULT_FILTER_STATE, NOW)).toEqual({});
    expect(isFilterActive(DEFAULT_FILTER_STATE)).toBe(false);
  });

  test("maps search, actors, groups, outcome and source", () => {
    const state: ActivityFilterState = {
      ...DEFAULT_FILTER_STATE,
      search: "  kopi  ",
      preset: "today",
      actors: ["c1", null],
      groups: ["record", "product"],
      outcome: "failed",
      source: "sync",
    };
    expect(toActivityFilter(state, NOW)).toEqual({
      search: "kopi",
      from: localMs(2026, 10, 26, 0, 0),
      to: localMs(2026, 10, 27, 0, 0),
      actors: ["c1", null],
      groups: ["record", "product"],
      outcome: "failed",
      source: "sync",
    });
    expect(isFilterActive(state)).toBe(true);
  });

  test("custom range bounds the selected days inclusively", () => {
    const state: ActivityFilterState = {
      ...DEFAULT_FILTER_STATE,
      preset: "custom",
      fromDate: "2026-10-01",
      toDate: "2026-10-05",
    };
    expect(toActivityFilter(state, NOW)).toEqual({
      from: localMs(2026, 10, 1, 0, 0),
      to: localMs(2026, 10, 6, 0, 0),
    });
  });

  test("custom range ignores malformed dates instead of failing", () => {
    const state: ActivityFilterState = {
      ...DEFAULT_FILTER_STATE,
      preset: "custom",
      fromDate: "2026-02-31",
      toDate: "",
    };
    expect(toActivityFilter(state, NOW)).toEqual({});
  });
});
