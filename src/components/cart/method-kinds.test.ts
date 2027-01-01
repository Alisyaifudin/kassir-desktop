/**
 * Pins how `+` seeds a new payment row. Methods are no longer unique per
 * transaction — a customer may pay the same account twice — so a new row picks
 * the first kind with an unused method while one exists and otherwise falls
 * back to cash; every method stays selectable in the row's picker either way.
 *
 * Run with:  bun test src/components/cart/method-kinds.test.ts
 */
import { describe, expect, test } from "bun:test";
import { methodIdsOfKind, nextMethodId } from "./method-kinds";
import type { MethodCatalog } from "~/services/method";

/** The four base methods, with two named QRIS accounts and BCA for transfer. */
const CATALOG: MethodCatalog = {
  methods: [
    { id: "1000", internalName: null, publicName: null, kind: "cash", deletedAt: null },
    { id: "1003", internalName: null, publicName: null, kind: "qris", deletedAt: null },
    { id: "1001", internalName: null, publicName: null, kind: "transfer", deletedAt: null },
    { id: "1002", internalName: null, publicName: null, kind: "debit", deletedAt: null },
    { id: "2001", internalName: "Mandiri", publicName: "Mandiri", kind: "qris", deletedAt: null },
    { id: "2002", internalName: "BNI", publicName: "BNI", kind: "qris", deletedAt: null },
    { id: "2003", internalName: "BCA", publicName: "BCA", kind: "transfer", deletedAt: null },
  ],
  defaults: { qris: "2001", transfer: "2003" },
};

const taken = (...ids: string[]) => new Set(ids);
const NO_IDS: ReadonlySet<string> = new Set();

describe("method kinds", () => {
  test("a kind offers its named accounts, then its base method", () => {
    expect(methodIdsOfKind(CATALOG, "qris")).toEqual(["2001", "2002", "1003"]);
    expect(methodIdsOfKind(CATALOG, "cash")).toEqual(["1000"]);
  });

  test("an unused method is preferred, in METHODS order", () => {
    expect(nextMethodId(CATALOG, NO_IDS)).toBe("1000");
    expect(nextMethodId(CATALOG, taken("1000"))).toBe("2001");
    // The draft's own order does not matter; only `METHODS` order does.
    expect(nextMethodId(CATALOG, taken("1001"))).toBe("1000");
  });

  test("a kind stays open while it still has an account left", () => {
    // QRIS Mandiri taken: the next free row lands on QRIS BNI.
    expect(nextMethodId(CATALOG, taken("1000", "2001"))).toBe("2002");
    expect(nextMethodId(CATALOG, taken("1000", "2001", "2002"))).toBe("1003");
    expect(nextMethodId(CATALOG, taken("1000", "1003", "2001", "2002"))).toBe("2003");
  });

  test("every method taken still adds a row, falling back to cash", () => {
    expect(
      nextMethodId(CATALOG, taken("1000", "1003", "1001", "1002", "2001", "2002", "2003")),
    ).toBe("1000");
  });
});
