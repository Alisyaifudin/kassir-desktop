import { describe, expect, test } from "bun:test";
import { Temporal } from "temporal-polyfill";
import { tz } from "~/lib/constants";
import type { ActivityRow } from "~/services/activity";
import {
  activityDayKey,
  activityDayLabel,
  appendRows,
  coalesceRows,
  groupActivityFeed,
} from "./util-feed";

function localMs(year: number, month: number, day: number, hour = 10, minute = 0, second = 0) {
  return Temporal.ZonedDateTime.from({
    timeZone: tz,
    year,
    month,
    day,
    hour,
    minute,
    second,
  }).epochMilliseconds;
}

function row(id: string, at: number, overrides: Partial<ActivityRow> = {}): ActivityRow {
  return {
    id,
    at,
    actorId: "c1",
    actorName: "Budi",
    actorRole: "admin",
    action: "product.update",
    entity: "product",
    entityId: "p1",
    entityLabel: "Kopi",
    outcome: "ok",
    detail: null,
    deviceId: "d1",
    source: "ui",
    ...overrides,
  };
}

const NOW = localMs(2026, 10, 26, 12, 0, 0);

describe("day grouping", () => {
  test("labels today, yesterday and older days", () => {
    expect(activityDayLabel(localMs(2026, 10, 26, 8, 0), NOW)).toBe("Hari ini");
    expect(activityDayLabel(localMs(2026, 10, 25, 23, 59), NOW)).toBe("Kemarin");
    expect(activityDayLabel(localMs(2026, 10, 20, 8, 0), NOW)).toBe("20 Oktober 2026");
    expect(activityDayKey(localMs(2026, 10, 26, 0, 1))).toBe("2026-10-26");
  });

  test("groups newest-first rows into one section per local day", () => {
    const rows = [
      row("a", localMs(2026, 10, 26, 11, 0)),
      row("b", localMs(2026, 10, 26, 10, 0)),
      row("c", localMs(2026, 10, 25, 10, 0)),
    ];
    const groups = groupActivityFeed(rows, NOW);
    expect(groups.map((group) => group.label)).toEqual(["Hari ini", "Kemarin"]);
    expect(groups[0]?.cards.flatMap((card) => card.rows.map((r) => r.id))).toEqual(["a", "b"]);
    expect(groups[1]?.cards[0]?.rows.map((r) => r.id)).toEqual(["c"]);
  });
});

describe("coalescing", () => {
  test("collapses consecutive edits on the same entity by the same actor within 2s", () => {
    const base = localMs(2026, 10, 26, 10, 0, 10);
    const rows = [
      row("a", base),
      row("b", base - 500),
      row("c", base - 1500),
    ];
    const cards = coalesceRows(rows);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.count).toBe(3);
    expect(cards[0]?.rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  test("does not collapse beyond the 2s window, across actors, or without an entity id", () => {
    const base = localMs(2026, 10, 26, 10, 0, 10);
    expect(coalesceRows([row("a", base), row("b", base - 2500)])).toHaveLength(2);
    expect(
      coalesceRows([row("a", base), row("b", base - 500, { actorId: "c2", actorName: "Sinta" })]),
    ).toHaveLength(2);
    expect(
      coalesceRows([row("a", base, { entityId: null }), row("b", base - 500, { entityId: null })]),
    ).toHaveLength(2);
  });

  test("appended pages coalesce with the previous tail", () => {
    const base = localMs(2026, 10, 26, 10, 0, 10);
    const first = appendRows(
      [row("a", base), row("b", base - 500)],
      [row("b", base - 500), row("c", base - 1000)],
    );
    expect(first.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(groupActivityFeed(first, NOW)[0]?.cards).toHaveLength(1);
    expect(groupActivityFeed(first, NOW)[0]?.cards[0]?.count).toBe(3);
  });

  test("same actor name but different entity keeps distinct cards", () => {
    const base = localMs(2026, 10, 26, 10, 0, 10);
    const cards = coalesceRows([row("a", base), row("b", base - 100, { entityId: "p2" })]);
    expect(cards).toHaveLength(2);
  });
});
