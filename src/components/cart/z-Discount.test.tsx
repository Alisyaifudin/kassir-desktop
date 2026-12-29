import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { DiscountKind, DiscountLine, Line } from "./types";
import { DiscountDialog } from "./z-Discount";

/**
 * The line-discount editor is `<Dialog modal={false}>`: Radix's focus trap
 * fights the kind `Select`'s portal on React 19, so the trap is dropped and the
 * dialog is portaled to `document.body`. This is the test that keeps the
 * keyboard held in anyway — the app shell must be inert while the editor is
 * open, and the dialog must announce itself as modal, or Tab (and a screen
 * reader) walks out into the cart grid behind the overlay and Enter edits money
 * under it.
 */
const line: Line = {
  id: "line-1",
  listingId: "l1",
  name: "Kopi",
  code: "",
  unit: 1,
  price: 10_000,
  qty: 1,
  discounts: [],
};

function renderDialog(open: boolean) {
  // The app shell, as `index.html` ships it: the dialog portals beside it.
  const root = document.createElement("div");
  root.id = "root";
  document.body.appendChild(root);
  render(
    <DiscountDialog open={open} onOpenChange={() => {}} line={line} onChange={() => {}} />,
    { container: root },
  );
  return root;
}

describe("DiscountDialog keyboard containment", () => {
  test("the app shell is inert and hidden while the editor is open", () => {
    const root = renderDialog(true);

    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    expect(root.hasAttribute("inert")).toBe(true);
    expect(root.getAttribute("aria-hidden")).toBe("true");

    root.remove();
  });

  test("nothing is made inert while the editor is closed", () => {
    const root = renderDialog(false);

    expect(root.hasAttribute("inert")).toBe(false);
    expect(root.hasAttribute("aria-hidden")).toBe(false);

    root.remove();
  });
});

function LiveDialog({ initial, writes }: { initial: Line; writes: DiscountLine[][] }) {
  const [current, setCurrent] = useState(initial);
  return (
    <DiscountDialog
      open
      onOpenChange={() => {}}
      line={current}
      onChange={(discounts) => {
        writes.push(discounts);
        setCurrent((currentLine) => ({ ...currentLine, discounts }));
      }}
    />
  );
}

function renderLive(kind: DiscountKind = "percent") {
  const root = document.createElement("div");
  root.id = "root";
  document.body.appendChild(root);
  const writes: DiscountLine[][] = [];
  const initial: Line = {
    ...line,
    price: 100_000,
    discounts: [{ id: "d1", value: 0, kind, eff: 0, total: 0 }],
  };
  render(<LiveDialog initial={initial} writes={writes} />, { container: root });
  return { root, writes };
}

/** The opened dialog selects the value cell without entering edit mode. */
async function selectValueCell() {
  const dialog = screen.getByRole("dialog");
  expect(dialog.querySelector("input")).toBeNull();
  const grid = dialog.querySelector('div[tabindex="0"]') as HTMLElement;
  expect(grid).not.toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(grid));
  return grid;
}

function valueInput(): HTMLInputElement {
  const input = screen.getByRole("dialog").querySelector("input");
  if (input === null) throw new Error("no value input");
  return input as HTMLInputElement;
}

describe("DiscountDialog typing and paste", () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator, "clipboard");
  let clipboardText = "";

  beforeEach(() => {
    clipboardText = "";
    Object.defineProperty(globalThis.navigator, "clipboard", {
      configurable: true,
      value: { readText: async () => clipboardText, writeText: async () => {} },
    });
  });

  afterEach(() => {
    if (originalClipboard === undefined) {
      delete (globalThis.navigator as unknown as { clipboard?: unknown }).clipboard;
    } else {
      Object.defineProperty(globalThis.navigator, "clipboard", originalClipboard);
    }
    document.querySelectorAll("#root").forEach((node) => node.remove());
  });

  test("opening the dialog selects the last value cell without editing", async () => {
    renderLive();
    await selectValueCell();
  });

  test("a digit on the selected value cell replaces it and opens the editor", async () => {
    const { writes } = renderLive();
    const grid = await selectValueCell();

    fireEvent.keyDown(grid, { key: "5" });

    const input = valueInput();
    expect(input.value).toBe("5");
    expect(writes.at(-1)?.[0]?.value).toBe(5);
    // The next digit appends instead of replacing the seed.
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 1]);
  });

  test("Ctrl+V pastes a number and opens the editor on it", async () => {
    const { writes } = renderLive("number");
    const grid = await selectValueCell();
    clipboardText = "Rp12.500";

    fireEvent.keyDown(grid, { key: "v", ctrlKey: true });

    await waitFor(() =>
      expect(screen.getByRole("dialog").querySelector("input")).not.toBeNull(),
    );
    expect(valueInput().value).toBe("Rp12.500");
    expect(writes.at(-1)?.[0]?.value).toBe(12_500);
  });

  test("Escape closes the kind select and ArrowDown only moves the selection", async () => {
    renderLive("pcs");
    const grid = await selectValueCell();

    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "Enter" });
    await waitFor(() => expect(screen.queryAllByRole("option").length).toBeGreaterThan(0));

    // Radix moves focus into the portaled list; Escape closes it.
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    await waitFor(() => expect(screen.queryAllByRole("option").length).toBe(0));
    // Focus is back on the grid, not on the select trigger; otherwise ArrowDown
    // opens the menu instead of moving a row down.
    expect(document.activeElement).toBe(grid);

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });

    expect(screen.queryAllByRole("option").length).toBe(0);
    const triggers = [
      ...screen.getByRole("dialog").querySelectorAll('[role="combobox"]'),
    ].map((trigger) => trigger.getAttribute("aria-expanded"));
    expect(triggers.length).toBeGreaterThan(0);
    expect(triggers.every((expanded) => expanded === "false")).toBe(true);
  });

  test("the webview paste event is a fallback when the clipboard API is missing", async () => {
    const { writes } = renderLive("percent");
    const grid = await selectValueCell();

    fireEvent.paste(grid, { clipboardData: { getData: () => "25" } });

    expect(valueInput().value).toBe("25");
    expect(writes.at(-1)?.[0]?.value).toBe(25);
  });
});
