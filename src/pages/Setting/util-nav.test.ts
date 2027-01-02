import { describe, expect, test } from "bun:test";
import { ALL_PERMISSION_CODES } from "~/lib/permissions";
import { navGroupsOf, navItemOf, navOf } from "./util-nav";

const ADMIN = [...ALL_PERMISSION_CODES];
const USER: string[] = [];

/**
 * The single source of truth for the settings destinations. The hub row list and
 * the sidebar both read it, so the order, the permission gate and the wording a
 * page quotes in its head all come from one table.
 */
describe("navOf", () => {
  test("an account with no permissions may open only their profile", () => {
    expect(navOf(USER).map((item) => item.path)).toEqual(["/setting/profile"]);
  });

  test("an admin sees every destination, in sidebar order", () => {
    expect(navOf(ADMIN).map((item) => item.label)).toEqual([
      "Profil",
      "Toko",
      "Data",
      "Gambar",
      "Sinkronisasi",
      "Printer",
      "Aktivitas",
      "Kebijakan",
    ]);
  });
});

describe("navItemOf", () => {
  test("finds the destination a screen belongs to", () => {
    const item = navItemOf("/setting/printer");

    expect(item.label).toBe("Printer");
    expect(item.section).toBe("Sistem");
    expect(item.description).not.toBe("");
  });

  test("an unknown path is a programming error, not a blank head", () => {
    expect(() => navItemOf("/setting/nope")).toThrow("Unknown settings path: /setting/nope");
  });
});

describe("navGroupsOf", () => {
  test("groups in section order and drops sections the account cannot open", () => {
    expect(navGroupsOf(USER).map((group) => group.section)).toEqual(["Akun"]);
    expect(navGroupsOf(ADMIN).map((group) => group.section)).toEqual([
      "Akun",
      "Toko",
      "Sistem",
    ]);
  });

  test("each group keeps the sidebar's item order", () => {
    const sistem = navGroupsOf(ADMIN).find((group) => group.section === "Sistem");
    expect(sistem?.items.map((item) => item.label)).toEqual([
      "Data",
      "Gambar",
      "Sinkronisasi",
      "Printer",
      "Aktivitas",
      "Kebijakan",
    ]);
  });

  test("profile has no permission; the admin screens carry their own code", () => {
    expect(navItemOf("/setting/profile").permission).toBeUndefined();
    expect(navItemOf("/setting/policies").permission).toBe("policy.manage");
  });
});
