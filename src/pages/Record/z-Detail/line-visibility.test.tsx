import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Effect, Stream } from "effect";
import type { RecordFull } from "~/services/record";
import { offerServiceStub } from "~/integration/service-proxy";
import { Listings } from "./z-Listings";
import { ExtrasTable } from "./ExtrasTable";

let permissions: string[] = [];
const user = () => ({
  id: "c1",
  name: "Ani",
  policyId: "custom",
  policyName: "Custom",
  permissions,
});
offerServiceStub({
  service: {
    auth: {
      get: () => Effect.succeed(user()),
      changes: Stream.fromEffect(Effect.succeed(user())),
    },
  },
});

const categories = [
  { id: "c-jual", name: "Jual", slug: "jual", builtin: true, order: 0 },
  { id: "c-custom", name: "Khusus", slug: "khusus", builtin: false, order: 1 },
];
const lines = [
  { lineId: "l1", source: "listing" as const, categoryId: "c-jual", auto: false, sourceRev: 1 },
  { lineId: "l2", source: "listing" as const, categoryId: "c-custom", auto: false, sourceRev: 1 },
  { lineId: "e1", source: "extra" as const, categoryId: "c-jual", auto: false, sourceRev: 1 },
  { lineId: "e2", source: "extra" as const, categoryId: "c-custom", auto: false, sourceRev: 1 },
];

const record = {
  id: "r1",
  mode: "incoming",
  fix: 0,
  subTotal: 30,
  total: 30,
  listings: [
    { id: "l1", productId: null, name: "Kopi", price: 10, qty: 1, capital: 5, total: 10, discounts: [], portions: [] },
    { id: "l2", productId: null, name: "Rahasia", price: 10, qty: 1, capital: 5, total: 10, discounts: [], portions: [] },
  ],
  extras: [
    { id: "e1", name: "Ongkir", kind: "number", value: 5, eff: 5, flag: 0 },
    { id: "e2", name: "Biaya Khusus", kind: "number", value: 5, eff: 5, flag: 0 },
  ],
} as unknown as RecordFull;

function renderBoth() {
  return render(
    <MemoryRouter>
      <Listings record={record} lines={lines} categories={categories} />
      <ExtrasTable record={record} lines={lines} categories={categories} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  permissions = ["record.view", "record.line.basic.view"];
});

describe("record line visibility", () => {
  test("basic sees built-in category lines and counts hidden ones", () => {
    renderBoth();
    expect(screen.getByText("Kopi")).toBeTruthy();
    expect(screen.getByText("Ongkir")).toBeTruthy();
    expect(screen.queryByText("Rahasia")).toBeNull();
    expect(screen.queryByText("Biaya Khusus")).toBeNull();
    expect(screen.getAllByText("1 baris disembunyikan")).toHaveLength(2);
  });

  test("full sees every category with nothing hidden", () => {
    permissions = ["record.view", "record.line.basic.view", "record.line.full.view"];
    renderBoth();
    expect(screen.getByText("Rahasia")).toBeTruthy();
    expect(screen.getByText("Biaya Khusus")).toBeTruthy();
    expect(screen.queryByText(/baris disembunyikan/)).toBeNull();
  });
});

afterEach(() => cleanup());
