import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { PhoneCombosPage } from "./PhonePage";

let storage: Awaited<ReturnType<typeof freshTill>>["storage"];

beforeEach(async () => {
  ({ storage } = await freshTill({
    products: [{ name: "Kopi", price: 10_000, stock: 10, capital: 6_000 }],
  }));
});

function renderCombos() {
  return render(
    <MemoryRouter initialEntries={["/combos"]}>
      <Routes>
        <Route path="/combos" element={<PhoneCombosPage />} />
        <Route path="/combos/new" element={<div>Combo baru</div>} />
        <Route path="/combos/:id" element={<div>Edit combo</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("phone combo list", () => {
  test("admin gets a circular FAB and no old bottom bar or empty action", async () => {
    renderCombos();
    expect(await screen.findByText("Belum ada combo")).toBeTruthy();
    expect(screen.queryByText("Buat combo")).toBeNull();
    const fab = screen.getByRole("link", { name: "Buat combo" });
    expect(fab.getAttribute("href")).toBe("/combos/new");
    expect(fab.getAttribute("title")).toBe("Buat combo");
    expect(fab.className).toContain("size-14");
    expect(fab.className).toContain("rounded-full");
    expect(fab.className).toContain("absolute");
    expect(fab.className).toContain("right-3");
    expect(fab.className).toContain("bottom-3");
    expect(screen.getAllByRole("link", { name: "Buat combo" })).toHaveLength(1);
    expect(document.querySelector(".border-t.bg-background.px-4.py-3")).toBeNull();
    const scroll = document.querySelector(".overflow-y-auto");
    expect(scroll?.className).toContain("pb-20");

    fireEvent.click(fab);
    await waitFor(() => expect(screen.getByText("Combo baru")).toBeTruthy());
  });

  test("card body is selectable and only the borderless pencil link navigates", async () => {
    const svc = tillService();
    const products = await Effect.runPromise(svc.product.get.all());
    const product = await Effect.runPromise(svc.product.get.byId(products[0]!.id));
    const listing = product.listings[0]!;
    await Effect.runPromise(
      svc.combo.add({
        name: "Paket Hemat",
        active: true,
        cover: null,
        components: [{ listingId: listing.id, quantity: 1, discounts: [] }],
        extraIds: [],
      }),
    );
    renderCombos();
    const name = await screen.findByText("Paket Hemat");
    expect(name.closest("a")).toBeNull();
    const list = screen.getByRole("list", { name: "Daftar combo" });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("aria-label")).toBe("Ubah Paket Hemat");
    expect(links[0]!.getAttribute("title")).toBe("Ubah");
    expect(links[0]!.className).not.toContain("border");
    fireEvent.click(name);
    expect(screen.queryByText("Edit combo")).toBeNull();
    fireEvent.click(links[0]!);
    await waitFor(() => expect(screen.getByText("Edit combo")).toBeTruthy());
  });

  test("non-admin does not get the FAB", async () => {
    storage.entries.set("user", { id: "c1", name: "Raisya", role: "user" });
    renderCombos();
    expect(await screen.findByText("Belum ada combo")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Buat combo" })).toBeNull();
  });
});
