import { beforeEach, describe, expect, test } from "bun:test";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { PhoneDock } from "~/phone/ui/PhoneDock";
import PhoneHomePage from "./PhoneHomePage";

const seed = {
  products: [{ name: "Kopi", price: 10_000, stock: 10, capital: 6_000 }],
};

beforeEach(async () => {
  await freshTill(seed);
});

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <PhoneHomePage />
              <PhoneDock />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function submit(mode: "incoming" | "outcoming", amount: number, credit = false) {
  const svc = tillService();
  const id = await Effect.runPromise(svc.transaction.add.new(mode));
  await Effect.runPromise(
    svc.transaction.listings.set(id, [
      {
        id: "l1",
        listingId: null,
        name: "Uji",
        code: "",
        unit: 1,
        price: amount,
        qty: 1,
        discounts: [],
      },
    ]),
  );
  await Effect.runPromise(
    svc.transaction.methods.set(id, [
      { id: "m1", methodId: "1000", value: credit ? 0 : amount },
    ]),
  );
  await Effect.runPromise(svc.transaction.submit(id, { cashier: "Raisya", credit }));
}

const MENU_LABELS = [
  "Toko",
  "Stok",
  "Transaksi",
  "Riwayat",
  "Produk",
  "Kategori",
  "Kombo",
  "Biaya Lainnya",
  "Laporan",
  "Uang",
  "Analisis",
  "Utang",
  "Pelanggan",
  "Kasir",
  "Metode",
  "Kontak",
  "Pengaturan",
];

describe("phone Home essential summary", () => {
  test("shows compact 2-cell summary, actions, and full Menu without debt/ledger/pockets/trend", async () => {
    await submit("incoming", 82_000);
    await submit("incoming", 20_000);
    await submit("outcoming", 102_000);
    await submit("incoming", 121_000, true);

    renderHome();
    expect(document.querySelector("main")?.className).toContain(
      "pb-[calc(5rem+env(safe-area-inset-bottom))]",
    );
    const summary = await screen.findByLabelText("Ringkasan hari ini");
    const text = () => (summary.textContent ?? "").replace(/\s+/g, "");
    await waitFor(() => expect(text()).toContain("Rp223.000"));
    expect(text()).toContain("Masukhariini");
    expect(text()).toContain("Keluarhariini");
    expect(text()).toContain("Rp102.000");
    expect(text()).toContain("3transaksi");
    expect(text()).toContain("1transaksi");
    expect(summary.className).toContain("grid-cols-2");
    expect(summary.className).toContain("border-border");
    expect(summary.className).toContain("border-y");
    expect(summary.className).toContain("w-full");
    expect(summary.className).toContain("divide-border");
    expect(summary.parentElement?.className).not.toContain("px-3");
    expect(summary.className).not.toContain("border-foreground");
    expect(summary.className).not.toContain("divide-foreground");
    expect(summary.className).not.toContain("grid-cols-3");
    expect(summary.children).toHaveLength(2);
    expect(summary.querySelectorAll(".truncate")).toHaveLength(0);
    expect(summary.textContent).not.toContain("Utang");
    expect(summary.textContent).not.toContain("catatan belum lunas");
    expect(within(summary).queryByRole("link")).toBeNull();

    // Ledger preview, pockets/Uang, and trend are hidden on phone Home.
    expect(screen.queryByRole("heading", { name: "Transaksi hari ini" })).toBeNull();
    expect(screen.queryByText("Belum ada transaksi hari ini")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Uang" })).toBeNull();
    expect(screen.queryByText("Belum ada kantong uang.")).toBeNull();
    expect(screen.queryByText("Kelola")).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();

    // Quick actions stay side-by-side links.
    const beli = screen.getByRole("link", { name: "Catat pembelian" });
    expect(beli.getAttribute("href")).toBe("/restock");
    expect(beli.className).toContain("border-border");
    expect(beli.className).not.toContain("border-foreground");
    const baru = screen.getByRole("link", { name: "Transaksi Baru" });
    expect(baru.getAttribute("href")).toBe("/pos");
    expect(baru.className).toContain("border-active");
    expect(baru.className).not.toContain("border-foreground");

    // Menu keeps every group and link in order.
    const menuHeading = screen.getByRole("heading", { name: "Menu" });
    const menu = menuHeading.closest("section")!;
    expect(summary.nextElementSibling?.contains(menu)).toBe(true);
    for (const group of ["Transaksi", "Katalog", "Laporan & Uang", "Data", "Sistem"]) {
      expect(within(menu).getByRole("heading", { name: group })).toBeTruthy();
    }
    const menuLinks = within(menu).getAllByRole("link");
    expect(menuLinks).toHaveLength(MENU_LABELS.length);
    expect(within(menu).getByRole("link", { name: /^Utang/ }).getAttribute("href")).toBe("/debt");
    expect(
      menuLinks.map((link) =>
        MENU_LABELS.find((label) => (link.textContent ?? "").startsWith(label)),
      ),
    ).toEqual(MENU_LABELS);

    const dock = screen.getByRole("navigation", { name: "Navigasi utama" });
    expect(summary.compareDocumentPosition(menu) & 4).toBe(4);
    expect(menu.compareDocumentPosition(dock) & 4).toBe(4);
  });

  test("empty day shows compact two-cell zero summary", async () => {
    renderHome();
    const summary = await screen.findByLabelText("Ringkasan hari ini");
    const text = () => (summary.textContent ?? "").replace(/\s+/g, "");
    await waitFor(() => expect(text().match(/Rp0/g)?.length).toBe(2));
    expect(text().match(/0transaksi/g)?.length).toBe(2);
    expect(summary.children).toHaveLength(2);
    expect(summary.textContent).not.toContain("Utang");
    expect(screen.queryByText("Tidak ada utang")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Transaksi hari ini" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Uang" })).toBeNull();
  });
});
