import { beforeEach, describe, expect, test } from "bun:test";
import type { RecordLineName } from "~/services/record";
import {
  buildRecordIndex,
  getRecordIndex,
  groupRecordLines,
  resetRecordIndex,
  searchRecords,
  type SearchableRecord,
} from "./index";

function record(
  id: string,
  options: { listings?: string[]; extras?: string[] } = {},
): SearchableRecord {
  return { id, listings: options.listings ?? [], extras: options.extras ?? [] };
}

function rank(records: SearchableRecord[], query: string): string[] {
  return searchRecords(buildRecordIndex(records), query).map((hit) => hit.id);
}

describe("record day search", () => {
  test("matches listing names with the shared fuzzy ladder", () => {
    const records = [
      record("kopi", { listings: ["Kopi Susu Botol"] }),
      record("teh", { listings: ["Teh Manis"] }),
    ];

    expect(rank(records, "kopi")).toEqual(["kopi"]);
    expect(rank(records, "kopsu")).toEqual([]);
    expect(rank(records, "kppi")).toEqual(["kopi"]);
  });

  test("matches extra names too, with typos", () => {
    const records = [
      record("kirim", { listings: ["Bubble Wrap"], extras: ["Ongkos Kirim"] }),
      record("diskon", { listings: ["Kopi"], extras: ["Diskon Grosir"] }),
    ];

    expect(rank(records, "ongkos")).toEqual(["kirim"]);
    expect(rank(records, "grosr")).toEqual(["diskon"]);
  });

  test("exact and closer matches outrank weaker ones across both fields", () => {
    const records = [
      record("listing-prefix", { listings: ["Kopi Susu"] }),
      record("extra-exact", { extras: ["Kopi"] }),
      record("listing-other", { listings: ["Teh"] }),
    ];

    expect(rank(records, "kopi")).toEqual(["extra-exact", "listing-prefix"]);
  });

  test("a record matches once even with several matching lines", () => {
    const records = [
      record("r1", { listings: ["Kopi", "Kopi Susu"], extras: ["Kopi"] }),
      record("r2", { listings: ["Teh"] }),
    ];

    expect(rank(records, "kopi")).toEqual(["r1"]);
  });

  test("an empty or punctuation-only query matches nothing", () => {
    const index = buildRecordIndex([record("r1", { listings: ["Kopi"] })]);
    expect(searchRecords(index, "")).toEqual([]);
    expect(searchRecords(index, "  ")).toEqual([]);
    expect(searchRecords(index, "…")).toEqual([]);
  });
});

describe("groupRecordLines", () => {
  test("groups listing and extra names per record, deduping repeats", () => {
    const lines: RecordLineName[] = [
      { recordId: "r1", kind: "listing", name: "Kopi" },
      { recordId: "r1", kind: "extra", name: "Ongkos Kirim" },
      { recordId: "r1", kind: "listing", name: "Kopi" },
      { recordId: "r2", kind: "extra", name: "Diskon" },
    ];

    expect(groupRecordLines(lines)).toEqual([
      { id: "r1", listings: ["Kopi"], extras: ["Ongkos Kirim"] },
      { id: "r2", listings: [], extras: ["Diskon"] },
    ]);
  });
});

describe("record index cache", () => {
  beforeEach(() => resetRecordIndex());

  test("reuses the index while names are unchanged", () => {
    const records = [record("r1", { listings: ["Kopi"], extras: ["Diskon"] })];
    const index = getRecordIndex(records);
    expect(getRecordIndex(records)).toBe(index);
  });

  test("rebuilds when a listing or extra name changes", () => {
    const index = getRecordIndex([record("r1", { listings: ["Kopi"] })]);
    expect(getRecordIndex([record("r1", { listings: ["Teh"] })])).not.toBe(index);
    expect(
      getRecordIndex([record("r1", { listings: ["Kopi"], extras: ["Diskon"] })]),
    ).not.toBe(index);
  });
});
