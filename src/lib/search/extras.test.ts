/**
 * Behaviour checks for the Tambahan extra-preset search ladder and its index
 * cache. It uses the same shared ladder/scale as the listing and combo indexes,
 * so the examples mirror those units: exact beats partial, prefix beats inner,
 * typo matches stay below clean matches, and the cache only rebuilds on a name
 * change.
 *
 * Run with:  bun test src/lib/search/extras.test.ts
 */
import { beforeEach, describe, expect, test } from "bun:test";
import {
  buildExtraIndex,
  getExtraIndex,
  resetExtraIndex,
  searchExtras,
  type SearchableExtra,
} from "./extras";

function extra(name: string, id = name): SearchableExtra {
  return { id, name };
}

function rank(extras: SearchableExtra[], query: string): string[] {
  return searchExtras(buildExtraIndex(extras), query).map((hit) => hit.id);
}

describe("extra search ladder", () => {
  test("exact name outranks a prefixed name", () => {
    const extras = [
      extra("Ongkos Kirim", "exact"),
      extra("Ongkos Kirim Reguler", "prefix"),
    ];
    expect(rank(extras, "ongkos kirim")).toEqual(["exact", "prefix"]);
  });

  test("a shorter exact name wins a tie over a longer prefixed name", () => {
    expect(rank([extra("Diskon Grosir"), extra("Diskon")], "diskon")).toEqual([
      "Diskon",
      "Diskon Grosir",
    ]);
  });

  test("case, accents and punctuation do not hide a match", () => {
    expect(rank([extra("Biaya Café ☕")], "cafe")).toEqual(["Biaya Café ☕"]);
    expect(rank([extra("Diskon Grosir")], "GROSIR")).toEqual(["Diskon Grosir"]);
  });

  test("a typo reaches the preset instead of returning nothing", () => {
    expect(rank([extra("Ongkos Kirim")], "ongks kirim")).toEqual(["Ongkos Kirim"]);
    expect(rank([extra("Diskon Grosir")], "grosr")).toEqual(["Diskon Grosir"]);
  });

  test("one word may match from inside another, like the listing bar", () => {
    expect(rank([extra("Ongkos Kirim")], "ongkos rim")).toEqual(["Ongkos Kirim"]);
  });

  test("short queries only match at a word boundary", () => {
    expect(rank([extra("Ongkos Kirim")], "on")).toEqual(["Ongkos Kirim"]);
    expect(rank([extra("Ongkos Kirim")], "os")).toEqual([]);
  });

  test("an empty or punctuation-only query returns nothing", () => {
    expect(rank([extra("Ongkos Kirim")], "")).toEqual([]);
    expect(rank([extra("Ongkos Kirim")], "  ")).toEqual([]);
    expect(rank([extra("Ongkos Kirim")], "…")).toEqual([]);
  });
});

describe("extra index cache", () => {
  beforeEach(() => resetExtraIndex());

  test("reuses the index while the searchable names are unchanged", () => {
    const extras = [extra("Ongkos Kirim", "e1")];
    const index = getExtraIndex(extras);

    expect(getExtraIndex(extras)).toBe(index);
    expect(getExtraIndex([extra("Ongkos Kirim", "e1")])).toBe(index);
  });

  test("rebuilds when a name changes", () => {
    const index = getExtraIndex([extra("Ongkos Kirim", "e1")]);
    expect(getExtraIndex([extra("Ongkos Kilat", "e1")])).not.toBe(index);
  });
});
