import { describe, expect, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import type { Record as RecordModel, RecordLineName } from "~/services/record";
import { useRecordSearch } from "./use-search";

function record(id: string): RecordModel {
  return {
    id,
    createdAt: 1,
    date: 1,
    paidAt: 1,
    creditAt: null,
    rounding: 0,
    isCredit: false,
    cashier: "kasir",
    mode: "incoming",
    pay: 10_000,
    note: "",
    fix: 0,
    customer: { name: "", phone: "" },
    supplier: { id: null, name: "" },
    subTotal: 10_000,
    total: 10_000,
    grandTotal: 10_000,
    change: 0,
    methods: [],
    updatedAt: 1,
    syncAt: null,
    deletedAt: null,
    pairId: null,
  };
}

const records = [record("kopi"), record("kirim"), record("teh")];
const lines: RecordLineName[] = [
  { recordId: "kopi", kind: "listing", name: "Kopi Susu" },
  { recordId: "kirim", kind: "listing", name: "Bubble Wrap" },
  { recordId: "kirim", kind: "extra", name: "Ongkos Kirim" },
  { recordId: "teh", kind: "listing", name: "Teh Manis" },
];

describe("useRecordSearch", () => {
  test("a blank query leaves the day untouched", () => {
    const { result } = renderHook(() => useRecordSearch(records, lines, ""));
    expect(result.current).toBe(records);
  });

  test("finds a record through its listing name", () => {
    const { result } = renderHook(() => useRecordSearch(records, lines, "kopi"));
    expect(result.current.map((item) => item.id)).toEqual(["kopi"]);
  });

  test("finds a record through its extra name, with typos", () => {
    const { result } = renderHook(() => useRecordSearch(records, lines, "ongks kirim"));
    expect(result.current.map((item) => item.id)).toEqual(["kirim"]);
  });

  test("returns no records when nothing matches", () => {
    const { result } = renderHook(() => useRecordSearch(records, lines, "zzzz"));
    expect(result.current).toEqual([]);
  });
});
