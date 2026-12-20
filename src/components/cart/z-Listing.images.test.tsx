import { afterAll, describe, expect, mock, test } from "bun:test";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Effect, Stream } from "effect";
import type { Listing } from "~/services/listing";
import type { ProductFull } from "~/services/product";
import type { Line } from "./types";
import { offerServiceStub } from "~/integration/service-proxy";

/**
 * The card's photo opens the product's gallery.
 *
 * A cart line carries one photo — the cover the search grid showed — so the sheet
 * has to ask for the rest. This is the seam between the two: the click, the read,
 * and the gallery arriving on the frame the card was already drawing.
 *
 * The box is drawn either way. Without a photo it holds the goods' own initial
 * (see `listingInitials`) rather than a grey square, and there is no gallery to
 * open — a line whose product has no picture is not a line with a missing cell.
 */
mock.module("~/lib/image", () => ({
  image: {
    load: (name: string) => Effect.succeed(`blob:${name}`),
    save: () => Effect.succeed(new ArrayBuffer(0)),
    del: () => Effect.succeed(undefined),
    size: () => Effect.succeed(0),
  },
}));

const cover = { name: "kopi-1.png", mime: "image/png" as const };

const listing: Listing = {
  id: "l1",
  productId: "p1",
  name: "Kopi Susu 250ml",
  price: 10_000,
  unit: 1,
  kind: "retail",
  code: "899123",
  cover,
  stock: 10,
  productName: "Kopi Susu",
  altNames: [],
};

/** The same catalogue with nothing to show for it: no cover on the product. */
const plain: Listing = {
  id: "l2",
  productId: "p2",
  name: "Teh Manis",
  price: 5_000,
  unit: 1,
  kind: "retail",
  code: "899124",
  cover: null,
  stock: 4,
  productName: "Teh Manis",
  altNames: [],
};

const product: ProductFull = {
  id: "p1",
  name: "Kopi Susu",
  note: "",
  flag: 0,
  altNames: [],
  listings: [
    {
      id: "l1",
      productId: "p1",
      name: "Kopi Susu 250ml",
      price: 10_000,
      unit: 1,
      kind: "retail",
      code: "899123",
      updatedAt: 0,
      syncAt: null,
    },
  ],
  stock: 10,
  capital: 8_000,
  maxCapital: 9_000,
  cover: { id: "i1", productId: "p1", order: 0, ...cover, updatedAt: 0, syncAt: null },
  updatedAt: 0,
  syncAt: null,
  stocks: [],
  properties: [],
  productNames: [],
  images: [
    { id: "i1", productId: "p1", order: 0, ...cover, updatedAt: 0, syncAt: null },
    {
      id: "i2",
      productId: "p1",
      order: 1,
      name: "kopi-2.png",
      mime: "image/png",
      updatedAt: 0,
      syncAt: null,
    },
  ],
  categoryIds: [],
};

offerServiceStub({
  service: {
    listing: {
      get: {
        // Both goods, whatever was asked: the pick goes by the exact code the
        // search bar was given (see `bestResult`).
        search: () => Effect.succeed([listing, plain]),
        all: () => Effect.succeed([listing, plain]),
      },
    },
    product: {
      get: {
        byId: () => Effect.succeed(product),
        changesFull: Stream.make([product]),
      },
    },
  },
});

const { Listing: Goods } = await import("./z-Listing");

afterAll(() => {
  mock.restore();
});

function Harness({ writes }: { writes: Line[][] }) {
  const [lines, setLines] = useState<Line[]>([]);
  return (
    <MemoryRouter>
      <Goods
        mode="sale"
        lines={lines}
        issues={new Map()}
        onChange={(next) => {
          writes.push(next);
          setLines(next);
        }}
        focusSearch={0}
        focused
        onActivate={() => {}}
      />
    </MemoryRouter>
  );
}

/** One line taken from the search, and the photo the card drew for it. */
async function openGallery() {
  const writes: Line[][] = [];
  render(<Harness writes={writes} />);
  const search = screen.getByPlaceholderText(
    "Cari barang atau kombo untuk dijual...",
  ) as HTMLInputElement;
  fireEvent.change(search, { target: { value: "899123" } });
  fireEvent.keyDown(search, { key: "Enter" });
  await waitFor(() => expect(writes).toHaveLength(1));
  const line = writes[0]?.[0];
  if (line === undefined) throw new Error("no line");

  fireEvent.click(screen.getByTitle("Lihat gambar produk (Enter)"));
  await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
  return line;
}

describe("the card's photo", () => {
  test("opens the product's gallery, on the cover the card shows", async () => {
    await openGallery();

    // The product's own name titles the sheet; the line only knows its listing.
    expect(await screen.findByText("Kopi Susu")).toBeTruthy();
    // Both photos, and the frame on the first — the one the thumbnail drew.
    expect(await screen.findByRole("button", { name: "Gambar 2" })).toBeTruthy();
    expect(await screen.findByAltText("Gambar 1 dari 2")).toBeTruthy();
  });

  test("the arrows walk the product's photos", async () => {
    await openGallery();

    const next = await screen.findByRole("button", { name: "Gambar berikutnya" });
    fireEvent.click(next);

    expect(await screen.findByAltText("Gambar 2 dari 2")).toBeTruthy();
  });

  test("clicking the photo does not move the cart's cursor", async () => {
    const writes: Line[][] = [];
    render(<Harness writes={writes} />);
    const search = screen.getByPlaceholderText(
      "Cari barang atau kombo untuk dijual...",
    ) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "899123" } });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(writes).toHaveLength(1));
    const before = selectedCells();

    fireEvent.click(screen.getByTitle("Lihat gambar produk (Enter)"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());

    // Clicking with the mouse opens the gallery without moving the keyboard's
    // cursor — and it is the gallery, not the detail sheet, that came up.
    expect(selectedCells()).toEqual(before);
    expect(screen.queryByText("Di keranjang")).toBeNull();
  });

  test("the arrows reach the photo and Enter opens the gallery", async () => {
    const writes: Line[][] = [];
    render(<Harness writes={writes} />);
    const search = screen.getByPlaceholderText(
      "Cari barang atau kombo untuk dijual...",
    ) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "899123" } });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(writes).toHaveLength(1));
    const line = writes[0]?.[0];
    if (line === undefined) throw new Error("no line");
    const grid = screen.getByRole("grid", { name: "Barang yang dijual" });

    // Down out of the search bar into the goods, then left past `no#` onto the
    // photo. A card with a cover has that cell; one without has nothing to land on.
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(document.getElementById(`cell-${line.id}-image`)?.getAttribute("aria-selected")).toBe(
      "true",
    );

    fireEvent.keyDown(grid, { key: "Enter" });
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(screen.queryByText("Di keranjang")).toBeNull();
  });

  function selectedCells(): string[] {
    return [...document.querySelectorAll('[aria-selected="true"]')].map((cell) => cell.id);
  }
});

/** One coverless line, taken from the search like any other. */
async function addPlainLine() {
  const writes: Line[][] = [];
  render(<Harness writes={writes} />);
  const search = screen.getByPlaceholderText(
    "Cari barang atau kombo untuk dijual...",
  ) as HTMLInputElement;
  fireEvent.change(search, { target: { value: "899124" } });
  fireEvent.keyDown(search, { key: "Enter" });
  await waitFor(() => expect(writes).toHaveLength(1));
  const line = writes[0]?.[0];
  if (line === undefined) throw new Error("no line");
  return line;
}

describe("the card without a photo", () => {
  test("keeps the box and puts the goods' initial in it", async () => {
    await addPlainLine();

    // `Teh Manis` has no picture in the catalogue, and still gets the column
    // every other line has — `TM`, not a grey square.
    expect(screen.getByTestId("cart-line-thumb-empty").textContent).toBe("TM");
  });

  test("is a cell the arrows reach, with no gallery behind it", async () => {
    const line = await addPlainLine();

    // Every card has the photo's column, so the box is a cell like any other —
    // there is nothing to click and nothing to open, which is all the missing
    // title and cursor say.
    const box = document.getElementById(`cell-${line.id}-image`);
    expect(box).not.toBeNull();
    expect(box?.getAttribute("role")).toBe("gridcell");
    expect(screen.queryByTitle("Lihat gambar produk (Enter)")).toBeNull();

    // A click puts the cursor on the box — it is a cell — and opens nothing.
    fireEvent.click(screen.getByTestId("cart-line-thumb-empty"));
    await act(async () => {});
    expect(box?.getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("Enter on the empty box opens nothing", async () => {
    const line = await addPlainLine();
    const grid = screen.getByRole("grid", { name: "Barang yang dijual" });

    // Down into the goods, then left twice: `Nama` → `no#` → the box, which is
    // a stop on the walk whether or not there is a picture in it.
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(document.getElementById(`cell-${line.id}-image`)?.getAttribute("aria-selected")).toBe(
      "true",
    );

    fireEvent.keyDown(grid, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

/**
 * Down and up on the photo.
 *
 * The box is drawn beside both of its card's rows, so the row model carries it
 * twice — and a plain step moved the cursor from its top half into its bottom half,
 * one press that changed nothing on screen before the next one finally left the
 * card. A step off the photo leaves for the neighbouring card instead, and arrives
 * in the half the direction came from, which is the half `right` then leaves into.
 */
describe("up and down on the photo", () => {
  /** Two cards: one with a cover, one without — both have the box. */
  async function twoCards() {
    const writes: Line[][] = [];
    render(<Harness writes={writes} />);
    const search = screen.getByPlaceholderText(
      "Cari barang atau kombo untuk dijual...",
    ) as HTMLInputElement;

    for (const code of ["899123", "899124"]) {
      fireEvent.change(search, { target: { value: code } });
      fireEvent.keyDown(search, { key: "Enter" });
      await waitFor(() => expect(writes).toHaveLength(code === "899123" ? 1 : 2));
    }
    const lines = writes.at(-1) ?? [];
    if (lines.length !== 2) throw new Error(`expected two cards, got ${lines.length}`);
    return lines;
  }

  /** Into the first card, and onto its photo. */
  function ontoFirstPhoto(lineId: string) {
    const grid = screen.getByRole("grid", { name: "Barang yang dijual" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(shown()).toEqual([`cell-${lineId}-image`]);
    return grid;
  }

  test("down leaves for the next card's photo, in one press", async () => {
    const [first, second] = await twoCards();
    const grid = ontoFirstPhoto(first!.id);

    fireEvent.keyDown(grid, { key: "ArrowDown" });
    expect(shown()).toEqual([`cell-${second!.id}-image`]);

    // Arrived from above, so the box's top half is where the cursor stands: right
    // opens into the number.
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(shown()).toEqual([`cell-${second!.id}-no`]);
    await settledThumb();
  });

  test("up leaves for the previous card's photo, in one press", async () => {
    const [first, second] = await twoCards();
    const grid = ontoFirstPhoto(first!.id);

    fireEvent.keyDown(grid, { key: "ArrowDown" });
    expect(shown()).toEqual([`cell-${second!.id}-image`]);

    fireEvent.keyDown(grid, { key: "ArrowUp" });
    expect(shown()).toEqual([`cell-${first!.id}-image`]);

    // Arrived from below, so the cursor stands in the box's bottom half: right
    // opens into the handle.
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(shown()).toEqual([`cell-${first!.id}-grip`]);
    await settledThumb();
  });
});

/** One line taken from the search, with the photo its card draws. */
async function addCoverLine() {
  const writes: Line[][] = [];
  render(<Harness writes={writes} />);
  const search = screen.getByPlaceholderText(
    "Cari barang atau kombo untuk dijual...",
  ) as HTMLInputElement;
  fireEvent.change(search, { target: { value: "899123" } });
  fireEvent.keyDown(search, { key: "Enter" });
  await waitFor(() => expect(writes).toHaveLength(1));
  const line = writes[0]?.[0];
  if (line === undefined) throw new Error("no line");
  return line;
}

function shown(): string[] {
  return [...document.querySelectorAll('[aria-selected="true"]')].map((cell) => cell.id);
}

/** Let the card's photo finish loading: its url arrives a tick after the frame. */
async function settledThumb(): Promise<void> {
  await act(async () => {});
}

/**
 * Walking in and out of the photo with the arrow keys.
 *
 * The photo is one box standing beside both rows of its card, and the walk is
 * otherwise row-major — which used to take a handle-left up to the `x` of the row
 * above, stepping over the box that is visibly right there, and always handed the
 * photo back to the number on the way right.
 */
describe("walking in and out of the photo", () => {
  /** Down into the goods, left onto the number, down onto the handle. */
  function ontoTheHandle(lineId: string) {
    const grid = screen.getByRole("grid", { name: "Barang yang dijual" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    expect(shown()).toEqual([`cell-${lineId}-grip`]);
    return grid;
  }

  test("left out of the handle lands on the photo, and right comes back to the handle", async () => {
    const line = await addCoverLine();
    const grid = ontoTheHandle(line.id);

    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(shown()).toEqual([`cell-${line.id}-image`]);

    // Back where it came from: the handle, not the number above it.
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(shown()).toEqual([`cell-${line.id}-grip`]);
    await settledThumb();
  });

  test("a photo entered from the top hands back to the number", async () => {
    const line = await addCoverLine();
    const grid = screen.getByRole("grid", { name: "Barang yang dijual" });

    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(shown()).toEqual([`cell-${line.id}-no`]);
    fireEvent.keyDown(grid, { key: "ArrowLeft" });
    expect(shown()).toEqual([`cell-${line.id}-image`]);

    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(shown()).toEqual([`cell-${line.id}-no`]);
    await settledThumb();
  });

  test("one more left out of the photo steps up to the row above", async () => {
    const line = await addCoverLine();

    fireEvent.keyDown(ontoTheHandle(line.id), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("grid", { name: "Barang yang dijual" }), {
      key: "ArrowLeft",
    });

    // The photo is the leftmost cell of its card, so the step leaves the card the
    // way it came in: up into the header's last cell.
    expect(shown()).toEqual(["cell-header-toggle"]);
    await settledThumb();
  });
});
