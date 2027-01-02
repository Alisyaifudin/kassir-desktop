import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Effect, Stream } from "effect";
import type { ProductFull } from "~/services/product";
import type { AppService } from "~/services/wiring";
import { offerServiceStub } from "~/integration/service-proxy";
import { EditPane } from "./z-EditPane";

afterEach(cleanup);

const positive = {
  id: "s1",
  productId: "p1",
  value: 5,
  capital: 500,
  createdAt: 1,
  updatedAt: 1,
};

const zero = {
  id: "s2",
  productId: "p1",
  value: 0,
  capital: 700,
  createdAt: 2,
  updatedAt: 2,
};

function product(stocks: ProductFull["stocks"]): ProductFull {
  return {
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
    stock: stocks.reduce((sum, lot) => sum + lot.value, 0),
    capital: 500,
    maxCapital: 700,
    cover: null,
    updatedAt: 2,
    syncAt: null,
    stocks,
    properties: [],
    productNames: [],
    images: [],
    categoryIds: [],
  };
}

function subtree() {
  return render(
    <MemoryRouter>
      <EditPane product={product([positive, zero])} />
    </MemoryRouter>,
  );
}

function stub(remove: (productId: string, stockId: string) => Effect.Effect<void, never>) {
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
      category: { get: { changes: Stream.make([]) } },
      product: {
        stock: {
          remove,
          recalculate: () => Effect.succeed({ changed: 0, stocks: [] }),
        },
        get: { byId: () => Effect.sync(() => product([positive])) },
      },
    } as unknown as AppService,
  });
}

describe("product stock deletion in the edit tab", () => {
  test("only a zero lot with another lot is removable", async () => {
    const calls: string[] = [];
    stub((productId, stockId) =>
      Effect.sync(() => {
        calls.push(`${productId}:${stockId}`);
      }),
    );
    subtree();

    // The positive lot's trash button is disabled; the folded zero lot's is not.
    const before = screen.getAllByRole("button", { name: "Hapus lot" });
    expect(before.filter((button) => !button.hasAttribute("disabled"))).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /lot habis/ }));
    const afterOpen = screen.getAllByRole("button", { name: "Hapus lot" });
    const enabled = afterOpen.filter((button) => !button.hasAttribute("disabled"));
    expect(enabled).toHaveLength(1);

    fireEvent.click(enabled[0]!);
    // Draft-only: the row disappears now, but nothing is written until Simpan.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /lot habis/ })).toBeNull(),
    );
    expect(calls).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(calls).toEqual(["p1:s2"]));
  });

  test("the last zero lot cannot be removed", () => {
    stub(() => Effect.void);
    render(
      <MemoryRouter>
        <EditPane product={product([zero])} />
      </MemoryRouter>,
    );

    const buttons = screen.getAllByRole("button", { name: "Hapus lot" });
    expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(true);
  });
});
