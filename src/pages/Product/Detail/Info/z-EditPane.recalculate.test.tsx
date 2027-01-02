import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Effect, Stream } from "effect";
import type { ProductFull } from "~/services/product";
import type { AppService } from "~/services/wiring";
import { offerServiceStub } from "~/integration/service-proxy";
import { EditPane } from "./z-EditPane";

const lot = {
  id: "s1",
  productId: "p1",
  value: 99,
  capital: 1234,
  createdAt: 1,
  updatedAt: 1,
};

const product: ProductFull = {
  id: "p1",
  name: "Kopi",
  note: "",
  flag: 0,
  altNames: [],
  listings: [
    {
      id: "l1",
      productId: "p1",
      name: "Kopi",
      price: 10_000,
      unit: 1,
      kind: "",
      code: null,
      updatedAt: 1,
      syncAt: null,
    },
  ],
  stock: 99,
  capital: 1234,
  maxCapital: 1234,
  cover: null,
  updatedAt: 1,
  syncAt: null,
  stocks: [lot],
  properties: [],
  productNames: [],
  images: [],
  categoryIds: [],
};

describe("product edit stock recalculation", () => {
  test("Kalkulasi ulang runs the journal fold and updates the displayed lot", async () => {
    const calls: string[] = [];
    const repaired = { ...lot, value: 5, capital: 500 };
    offerServiceStub({
      service: {
        auth: {
          get: () =>
            Effect.succeed({
              id: "c1",
              name: "Ani",
              policyId: "pol_admin",
              policyName: "Admin",
              permissions: ["product.view", "product.edit", "product.delete", "product.stock.adjust"],
            }),
          changes: Stream.make({
            id: "c1",
            name: "Ani",
            policyId: "pol_admin",
            policyName: "Admin",
            permissions: ["product.view", "product.edit", "product.delete", "product.stock.adjust"],
          }),
        },
        category: {
          get: {
            changes: Stream.make([]),
          },
        },
        product: {
          stock: {
            recalculate: (id: string) =>
              Effect.sync(() => {
                calls.push(id);
                return { changed: 1, stocks: [repaired] };
              }),
          },
          get: {
            byId: () => Effect.succeed({ ...product, stock: 5, capital: 500, stocks: [repaired] }),
          },
        },
      } as unknown as AppService,
    });

    render(
      <MemoryRouter>
        <EditPane product={product} />
      </MemoryRouter>,
    );

    expect(screen.getByTitle("Sesuaikan stok (tambah / kurang)").textContent).toContain("99");
    fireEvent.click(screen.getByRole("button", { name: /Kalkulasi ulang/ }));

    await waitFor(() => expect(calls).toEqual(["p1"]));
    await waitFor(() =>
      expect(screen.getByTitle("Sesuaikan stok (tambah / kurang)").textContent).toContain("5"),
    );
  });
});
