import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Effect } from "effect";
import type { Draft } from "~/services/transaction";
import type { MethodCatalog } from "~/services/method";
import { offerServiceStub } from "~/integration/service-proxy";

offerServiceStub({
  service: {
    transaction: {
      methods: { set: () => Effect.void },
      set: { rounding: () => Effect.void },
    },
  },
});

const { Methods } = await import("./z-Methods");

const catalog: MethodCatalog = {
  methods: [{ id: "1003", internalName: null, publicName: null, kind: "qris", deletedAt: null }],
  defaults: {},
};

const draft = {
  id: "d1",
  mode: "incoming",
  fix: 0,
  rounding: 0,
  methods: [{ id: "m1", methodId: "1003", value: 0 }],
} as Draft;

function renderMethods({ onExitUp }: { onExitUp?: () => void } = {}) {
  render(
    <Methods
      draft={draft}
      catalog={catalog}
      focusPayment={0}
      focusRounding={0}
      focused
      onActivate={() => {}}
      onExitUp={onExitUp}
      onFocusPay={() => {}}
    />,
  );
  return screen.getByRole("grid");
}

describe("payment rounding cell", () => {
  test("a click selects it without opening the editor", () => {
    renderMethods();
    const cell = document.getElementById("cell-payment-rounding") as HTMLElement;

    fireEvent.click(cell);

    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("a digit typed on the selected cell opens the editor with that digit", () => {
    const grid = renderMethods();
    const cell = document.getElementById("cell-payment-rounding") as HTMLElement;
    fireEvent.click(cell);

    fireEvent.keyDown(grid, { key: "5" });

    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.value).toBe("Rp5");
  });

  test("ArrowUp leaves upward only when the screen provides an exit", () => {
    let exits = 0;
    const withExit = renderMethods({ onExitUp: () => (exits += 1) });
    fireEvent.keyDown(withExit, { key: "ArrowUp" });
    expect(exits).toBe(1);
  });

  test("ArrowUp on the top cell stays put with no grid above", () => {
    const grid = renderMethods();
    fireEvent.keyDown(grid, { key: "ArrowUp" });
    expect(grid.getAttribute("aria-activedescendant")).toBe("cell-payment-rounding");
  });
});

describe("payment amount cell", () => {
  test("a click selects it without opening the editor", () => {
    renderMethods();
    const cell = document.getElementById("cell-payment-amount") as HTMLElement;

    fireEvent.click(cell);

    expect(screen.queryByRole("textbox")).toBeNull();
  });

  test("a digit typed on the selected cell opens the editor with that digit", () => {
    const grid = renderMethods();
    const cell = document.getElementById("cell-payment-amount") as HTMLElement;
    fireEvent.click(cell);

    fireEvent.keyDown(grid, { key: "5" });

    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.value).toBe("Rp5");
  });
});
