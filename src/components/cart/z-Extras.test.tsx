import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import Decimal from "decimal.js";
import type { Extra, ExtraPreset } from "./types";
import { scopedModuleMock } from "../../../test/real-modules";

/**
 * The "Tambahan" grid is the keyboard path every charge goes through, and its
 * bugs are invisible to the geometry unit tests: Enter inside the preset list
 * used to run twice (the list picked the highlighted preset, then the grid
 * appended `results[0]` from the same stale `extras` prop, so the first write
 * was lost) and the cashier got the wrong charge on the receipt.
 *
 * These tests dispatch real key events through the rendered grid and stub the
 * catalog at the service boundary (`useExtraPresets` is the Extra service's
 * projection), never at component internals.
 */
const presets: ExtraPreset[] = [
  { id: "e1", name: "Ongkos Kirim", kind: "number", value: 10_000, flag: 0 },
  { id: "e2", name: "Diskon Grosir", kind: "number", value: 2_000, flag: 0 },
  { id: "e3", name: "Ongkos Packing", kind: "number", value: 5_000, flag: 0 },
];

scopedModuleMock("~/components/cart/use-extra-presets", { useExtraPresets: () => presets });

const { Extras } = await import("./z-Extras");

function Harness({ writes }: { writes: Extra[][] }) {
  const [extras, setExtras] = useState<Extra[]>([]);
  return (
    <Extras
      mode="sale"
      extras={extras}
      subtotal={new Decimal(10_000)}
      focusSearch={0}
      onChange={(next) => {
        writes.push(next);
        setExtras(next);
      }}
    />
  );
}

function renderGrid() {
  const writes: Extra[][] = [];
  render(<Harness writes={writes} />);
  const search = screen.getByPlaceholderText("Cari biaya tambahan...") as HTMLInputElement;
  return { writes, search };
}

/** Type a query that matches both presets and hand focus to the preset list. */
function searchAndEnterList(search: HTMLInputElement) {
  fireEvent.change(search, { target: { value: "o" } });
  fireEvent.keyDown(search, { key: "ArrowDown" });
  const list = document.activeElement as HTMLElement | null;
  expect(list).not.toBeNull();
  return list!;
}

describe("Tambahan grid keyboard", () => {
  beforeEach(() => {
    // Each test starts from a clean DOM; the module-level presets are read-only.
  });

  test("Enter adds the highlighted preset, not the first one", () => {
    const { writes, search } = renderGrid();
    const list = searchAndEnterList(search);

    // Walk to the second preset, then take it.
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "Enter" });

    // One write, and it is the highlighted preset: the grid must not also
    // append `results[0]` from the same stale `extras` prop.
    expect(writes).toHaveLength(1);
    expect(writes[0]?.map((extra) => extra.name)).toEqual(["Ongkos Packing"]);
    expect(writes[0]?.[0]?.value).toBe(5_000);
  });

  test("Enter on the first preset still adds exactly one row", () => {
    const { writes, search } = renderGrid();
    const list = searchAndEnterList(search);

    fireEvent.keyDown(list, { key: "Enter" });

    expect(writes).toHaveLength(1);
    expect(writes[0]?.map((extra) => extra.name)).toEqual(["Ongkos Kirim"]);
  });

  test("a typo in the search still reaches the preset", () => {
    const { writes, search } = renderGrid();

    fireEvent.change(search, { target: { value: "ongks" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(writes).toHaveLength(1);
    expect(writes[0]?.map((extra) => extra.name)).toEqual(["Ongkos Kirim"]);
  });

  test("Enter in the search field itself adds the first match once", () => {
    const { writes, search } = renderGrid();

    fireEvent.change(search, { target: { value: "grosir" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(writes).toHaveLength(1);
    expect(writes[0]?.map((extra) => extra.name)).toEqual(["Diskon Grosir"]);
  });

  test("horizontal arrows stay in the preset list instead of moving the grid", () => {
    const { search } = renderGrid();
    const list = searchAndEnterList(search);

    fireEvent.keyDown(list, { key: "ArrowRight" });

    // Still in the list: the grid did not take the selection back.
    expect(document.activeElement).toBe(list);
  });

  test("a digit on the selected Nilai cell opens its editor with that digit", () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));

    // Select the amount (the row's own `Nilai` cell), then type over it.
    fireEvent.click(screen.getByText("Nilai"));
    fireEvent.keyDown(screen.getByRole("grid", { name: "Biaya tambahan" }), { key: "5" });

    const cell = document.querySelector('[id$="-value"]') as HTMLElement;
    expect(cell.querySelector("input")?.value).toBe("Rp5");
  });

  test("clicking +manual adds one blank row to edit", () => {
    const { writes } = renderGrid();

    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));

    expect(writes).toHaveLength(1);
    expect(writes[0]).toHaveLength(1);
    expect(writes[0]?.[0]?.name).toBe("");
  });

  test("typing on the selected Nama cell opens its editor with that character", () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });
    // The manual row opens in the editor; leave it, keeping the cursor there.
    fireEvent.keyDown(document.querySelector('[id$="-name"] input') as HTMLInputElement, {
      key: "Escape",
    });

    fireEvent.keyDown(grid, { key: "O" });

    expect((document.querySelector('[id$="-name"] input') as HTMLInputElement | null)?.value).toBe(
      "O",
    );
  });

  test("Right at the end of a value commits it and moves to the next cell", () => {
    const { writes } = renderGrid();
    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));
    const name = document.querySelector('[id$="-name"] input') as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Ongkos" } });
    name.setSelectionRange(name.value.length, name.value.length);

    fireEvent.keyDown(name, { key: "ArrowRight" });

    expect(document.querySelector('[id$="-name"] input')).toBeNull();
    expect(writes.at(-1)?.[0]?.name).toBe("Ongkos");
    expect(document.querySelector('[id$="-value"]')?.getAttribute("aria-selected")).toBe("true");
  });

  /**
   * A manual row is also how a deduction that is not a product discount gets
   * onto the record. The `Nilai` editor used to be a positive-only rupiah field:
   * the minus was dropped as it was typed, so `-5.000` came out as `5.000` and
   * the charge went the wrong way.
   */
  test("a minus typed into Nilai makes the extra a deduction", () => {
    const { writes } = renderGrid();
    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));

    // The row opens on `Nama`; the amount is the cell beside it.
    fireEvent.click(screen.getByText("Nilai"));
    fireEvent.keyDown(screen.getByRole("grid", { name: "Biaya tambahan" }), { key: "Enter" });

    const input = document.querySelector('[id$="-value"] input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "-" } });
    fireEvent.change(input, { target: { value: "-5.000" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(writes[writes.length - 1]?.[0]?.value).toBe(-5_000);
  });

  test("a minus on the selected Nilai cell opens the editor negative", () => {
    const { writes } = renderGrid();
    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));
    // The manual row opens on `Nama`; leave it, then pick the amount cell.
    fireEvent.keyDown(document.querySelector('[id$="-name"] input') as HTMLInputElement, {
      key: "Escape",
    });
    fireEvent.click(screen.getByText("Nilai"));

    fireEvent.keyDown(screen.getByRole("grid", { name: "Biaya tambahan" }), { key: "-" });

    const input = document.querySelector('[id$="-value"] input') as HTMLInputElement;
    expect(input.value).toBe("-");
    fireEvent.change(input, { target: { value: "-5" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(writes[writes.length - 1]?.[0]?.value).toBe(-5);
  });

  test("after the kind select closes, the arrows still move the grid instead of reopening it", async () => {
    const { search } = renderGrid();
    fireEvent.change(search, { target: { value: "ongkos" } });
    fireEvent.keyDown(search, { key: "Enter" });
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });

    // Header → first extra row → name → value → kind.
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(grid.getAttribute("aria-activedescendant")).toMatch(/-kind$/);

    const trigger = screen.getByRole("combobox");
    fireEvent.keyDown(grid, { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "Persen" }));
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));

    // Radix used to hand focus back to the trigger, so the next arrow key
    // reopened the popover instead of moving the selection.
    expect(document.activeElement).toBe(grid);
    fireEvent.keyDown(grid, { key: "ArrowUp" });
    expect(grid.getAttribute("aria-activedescendant")).toBe("cell-header-search");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("option", { name: "Persen" })).toBeNull();
  });
});

describe("Tambahan dual checkbox", () => {
  const DUAL = 0b1;

  /** Add the first preset through the search field and hand back the grid. */
  function addPreset() {
    const { writes, search } = renderGrid();
    fireEvent.change(search, { target: { value: "ongkos" } });
    fireEvent.keyDown(search, { key: "Enter" });
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });
    return { writes, grid };
  }

  /** Header → first extra row → name, value, kind, eff, dual. */
  function walkToDual(grid: HTMLElement) {
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    for (let step = 0; step < 4; step += 1) fireEvent.keyDown(grid, { key: "ArrowRight" });
  }

  test("a preset arrives without the flag and Enter on the dual cell sets it", () => {
    const { writes, grid } = addPreset();
    walkToDual(grid);

    fireEvent.keyDown(grid, { key: "Enter" });

    const written = writes[writes.length - 1];
    expect(written?.[0]?.flag & DUAL).toBe(DUAL);
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox.getAttribute("data-state")).toBe("checked");

    fireEvent.keyDown(grid, { key: "Enter" });
    const cleared = writes[writes.length - 1];
    expect(cleared?.[0]?.flag & DUAL).toBe(0);
    expect(screen.getByRole("checkbox").getAttribute("data-state")).toBe("unchecked");
  });

  test("clicking the checkbox toggles the same flag the cell does", () => {
    const { writes } = addPreset();

    fireEvent.click(screen.getByRole("checkbox"));

    const written = writes[writes.length - 1];
    expect(written?.[0]?.flag & DUAL).toBe(DUAL);
    expect(screen.getByRole("checkbox").getAttribute("data-state")).toBe("checked");
  });
});

/**
 * The `dual` column belongs to the sale alone: a `dual` charge books an
 * extras-only `outcoming` twin, and a purchase is already one. Restock showed the
 * checkbox anyway — the row was the sale's row with a purchase layout — so this
 * pins that a purchase has no such cell to click, tab or arrow into.
 */
describe("the dual column is a sale's, not a purchase's", () => {
  function renderPurchase() {
    render(
      <Extras
        mode="purchase"
        extras={[{ id: "x1", name: "Ongkos Kirim", kind: "number", value: 10_000, flag: 0 }]}
        subtotal={new Decimal(10_000)}
        focusSearch={0}
        onChange={() => {}}
      />,
    );
    return screen.getByRole("grid", { name: "Biaya tambahan" });
  }

  test("a purchase draws neither the cell nor its checkbox", () => {
    renderPurchase();

    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText("dual")).toBeNull();
    expect(document.getElementById("extra-x1-dual")).toBeNull();
    // The charge is still there, read out where the column used to be.
    expect(document.getElementById("extra-x1-eff")).not.toBeNull();
  });

  test("the arrows walk eff straight into x", () => {
    const grid = renderPurchase();

    fireEvent.keyDown(grid, { key: "ArrowDown" });
    for (let step = 0; step < 5; step += 1) fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(grid.getAttribute("aria-activedescendant")).toBe("extra-x1-eff");

    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(grid.getAttribute("aria-activedescendant")).toBe("extra-x1-x");
  });
});

/**
 * The number cell is the row's drag handle, so the keyboard can reorder too:
 * Enter locks the row, up/down move it through the list (the same `arrayMove` a
 * drop uses), left/right hold still, and a click outside or Esc lets it go.
 */
describe("Tambahan locked row", () => {
  function twoExtras() {
    const { writes, search } = renderGrid();
    fireEvent.change(search, { target: { value: "ongkos" } });
    fireEvent.keyDown(search, { key: "Enter" });
    fireEvent.change(search, { target: { value: "ongkos" } });
    fireEvent.keyDown(search, { key: "Enter" });
    const [first, second] = writes.at(-1) ?? [];
    if (first === undefined || second === undefined) throw new Error("no extras");
    return { writes, first, second };
  }

  /** Header → first row's `Nama`, then left to its number cell. */
  function selectFirstNumber(grid: HTMLElement, firstId: string) {
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(grid.getAttribute("aria-activedescendant")).toBe(`extra-${firstId}-no`);
  }

  test("Enter on the number locks the row, and up/down move it", () => {
    const { writes, first, second } = twoExtras();
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });
    selectFirstNumber(grid, first.id);

    fireEvent.keyDown(grid, { key: "Enter" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    expect((writes.at(-1) ?? []).map((extra) => extra.id)).toEqual([second.id, first.id]);

    fireEvent.keyDown(grid, { key: "ArrowUp" });
    expect((writes.at(-1) ?? []).map((extra) => extra.id)).toEqual([first.id, second.id]);
  });

  test("left and right do nothing while a row is locked", () => {
    const { writes, first } = twoExtras();
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });
    selectFirstNumber(grid, first.id);
    fireEvent.keyDown(grid, { key: "Enter" });

    const before = writes.length;
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });

    expect(writes).toHaveLength(before);
    expect(grid.getAttribute("aria-activedescendant")).toBe(`extra-${first.id}-no`);
  });

  test("a click outside the locked row puts the arrows back on the cursor", () => {
    const { writes, first, second } = twoExtras();
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });
    selectFirstNumber(grid, first.id);
    fireEvent.keyDown(grid, { key: "Enter" });

    const before = writes.length;
    fireEvent.click(document.body);
    fireEvent.keyDown(grid, { key: "ArrowDown" });

    // The selection stepped to the next row's number cell; the order is untouched.
    expect(writes).toHaveLength(before);
    expect(grid.getAttribute("aria-activedescendant")).toBe(`extra-${second.id}-no`);
  });

  test("Esc also lets the locked row go", () => {
    const { writes, first, second } = twoExtras();
    const grid = screen.getByRole("grid", { name: "Biaya tambahan" });
    selectFirstNumber(grid, first.id);
    fireEvent.keyDown(grid, { key: "Enter" });

    const before = writes.length;
    fireEvent.keyDown(grid, { key: "Escape" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });

    expect(writes).toHaveLength(before);
    expect(grid.getAttribute("aria-activedescendant")).toBe(`extra-${second.id}-no`);
  });
});

/**
 * When the preset list may cover the rows.
 *
 * The filter waits for the pause (`SEARCH_DELAY`), so making the rows give way on
 * the first character left a hole where the charges were. The rows stay until the
 * filter has run for the text on screen, and then the pane keeps the floor while
 * there is text — a longer query must not flash the rows back.
 */
describe("Tambahan search focus and scrolling", () => {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 400));

  test("typing a query hands focus to the first preset automatically", async () => {
    const { search } = renderGrid();

    fireEvent.change(search, { target: { value: "ongkos" } });
    await pause();

    const list = screen.getByRole("listbox", { name: "Pilihan biaya tambahan" });
    expect(document.activeElement).toBe(list);
    expect(screen.getByRole("option", { name: /Ongkos Kirim/ }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  test("typing again while the list is focused keeps editing the query", async () => {
    const { search } = renderGrid();
    fireEvent.change(search, { target: { value: "ong" } });
    await pause();
    const list = screen.getByRole("listbox", { name: "Pilihan biaya tambahan" });

    fireEvent.keyDown(list, { key: "k" });
    expect(search.value).toBe("ongk");
    expect(document.activeElement).toBe(search);

    fireEvent.change(search, { target: { value: "ong" } });
    await pause();
    fireEvent.keyDown(screen.getByRole("listbox", { name: "Pilihan biaya tambahan" }), {
      key: "Backspace",
    });
    expect(search.value).toBe("on");
    expect(document.activeElement).toBe(search);
  });

  test("keyboard navigation scrolls the highlighted option into view", async () => {
    const { search } = renderGrid();
    fireEvent.change(search, { target: { value: "ongkos" } });
    await pause();

    const list = screen.getByRole("listbox", { name: "Pilihan biaya tambahan" });
    expect(document.activeElement).toBe(list);
    const second = screen.getByRole("option", { name: /Ongkos Packing/ });
    const calls: Array<ScrollIntoViewOptions | undefined> = [];
    const original = second.scrollIntoView;
    second.scrollIntoView = ((arg?: boolean | ScrollIntoViewOptions) => {
      calls.push(typeof arg === "object" ? arg : undefined);
    }) as typeof second.scrollIntoView;
    try {
      fireEvent.keyDown(list, { key: "ArrowDown" });
      await waitFor(() => expect(calls).toEqual([{ block: "nearest" }]));
      expect(second.getAttribute("aria-selected")).toBe("true");
    } finally {
      second.scrollIntoView = original;
    }
  });
});

describe("Tambahan search timing", () => {
  /** Past the debounce, with room for the filter and the pane to paint. */
  const pause = () => new Promise((resolve) => setTimeout(resolve, 400));
  const rows = () =>
    [...document.querySelectorAll('[role="gridcell"]')].filter((cell) =>
      (cell.id ?? "").startsWith("extra-"),
    );

  /** A grid with one blank row, so the rows have something to keep on screen. */
  function renderWithRow() {
    const { writes, search } = renderGrid();
    fireEvent.click(screen.getByRole("button", { name: /Manual/ }));
    expect(rows().length).toBeGreaterThan(0);
    return { writes, search };
  }

  test("the rows stay while the query is still inside its pause", async () => {
    const { search } = renderWithRow();

    fireEvent.change(search, { target: { value: "o" } });

    // Nothing has been filtered yet: the rows are what there is to show.
    expect(rows().length).toBeGreaterThan(0);
    expect(screen.queryByText("Ongkos Kirim")).toBeNull();

    await pause();
    expect(rows()).toHaveLength(0);
    expect(screen.queryByText("Ongkos Kirim")).not.toBeNull();
  });

  test("a longer query does not flash the rows back", async () => {
    const { search } = renderWithRow();

    fireEvent.change(search, { target: { value: "o" } });
    await pause();
    expect(screen.queryByText("Ongkos Kirim")).not.toBeNull();

    fireEvent.change(search, { target: { value: "ong" } });
    expect(rows()).toHaveLength(0);
  });

  test("clearing the bar brings the rows straight back", async () => {
    const { search } = renderWithRow();

    fireEvent.change(search, { target: { value: "o" } });
    await pause();
    expect(rows()).toHaveLength(0);

    fireEvent.change(search, { target: { value: "" } });
    expect(rows().length).toBeGreaterThan(0);
  });
});
