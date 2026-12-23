import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, RouterProvider, createMemoryRouter, useLocation } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { route } from "~/services/route/instance";
import { RouteSync } from "~/services/route/react";
import { PhoneTopbar } from "~/phone/ui/PhoneTopbar";
import { PhoneRecordListPage } from "./RecordListPage";
import { PhoneRecordItemPage } from "./RecordItemPage";
import { PhoneRecordSearchPage } from "./RecordSearchPage";

beforeEach(async () => {
  await freshTill();
});

async function sell(amount: number, options: { credit?: boolean; note?: string } = {}) {
  const svc = tillService();
  const id = await Effect.runPromise(svc.transaction.add.new("incoming"));
  await Effect.runPromise(
    svc.transaction.listings.set(id, [
      {
        id: "l1",
        listingId: null,
        name: "Kopi Susu Botol",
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
      { id: "m1", methodId: "1000", value: options.credit === true ? 0 : amount },
    ]),
  );
  if (options.note !== undefined) {
    await Effect.runPromise(svc.transaction.set.note(id, options.note));
  }
  return Effect.runPromise(
    svc.transaction.submit(id, { cashier: "Raisya", credit: options.credit === true }),
  );
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="pathname">{location.pathname}</output>;
}

function renderList() {
  return render(
    <MemoryRouter initialEntries={["/records"]}>
      <PhoneTopbar />
      <Routes>
        <Route path="/records" element={<PhoneRecordListPage />} />
        <Route path="/records/search" element={<div>Cari lengkap</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("phone record list", () => {
  test("flat controls/cards/footer keep search, filter, sort and day behavior", async () => {
    await sell(58_000, { note: "Kopi Susu Botol" });
    await sell(25_000, { credit: true });
    renderList();

    await waitFor(() => expect(screen.getByText("2 transaksi")).toBeTruthy());
    const cards = document.querySelectorAll("[data-record]");
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.className).toContain("rounded-none");
      expect(card.className).not.toContain("rounded-2xl");
      expect(card.className).not.toContain("shadow");
    }
    const normalCard = [...cards].find((card) => !card.className.includes("border-destructive"));
    expect(normalCard?.className).toContain("border-border");
    const creditCard = [...cards].find((card) => card.className.includes("border-destructive"));
    expect(creditCard?.className).toContain("border-destructive");
    expect(screen.getByText("Kredit")).toBeTruthy();
    expect(screen.getByText("Belum dibayar")).toBeTruthy();

    const masuk = screen.getByRole("button", { name: "Masuk" });
    const keluar = screen.getByRole("button", { name: "Keluar" });
    expect(masuk.getAttribute("aria-pressed")).toBe("true");
    expect(keluar.getAttribute("aria-pressed")).toBe("false");
    expect(masuk.className).toContain("bg-foreground");
    expect(masuk.className).toContain("rounded-none");

    const search = screen.getByRole("searchbox", { name: "Cari transaksi" });
    expect(search.className).toContain("rounded-none");
    const searchButton = screen.getByRole("button", { name: "Pencarian komprehensif" });
    expect(searchButton.className).toContain("border-l");
    expect(searchButton.className).toContain("border-border");

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Kategori Pembayaran" })).toBeTruthy());
    expect(screen.getByRole("checkbox", { name: /Tunai/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Kategori Pembayaran" })).toBeNull());

    const waktu = screen.getByRole("button", { name: /Urutkan menurut Waktu/ });
    const total = screen.getByRole("button", { name: /Urutkan menurut Total/ });
    expect(waktu.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(total);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Urutkan menurut Total/ }).getAttribute("aria-pressed")).toBe(
        "true",
      ),
    );
    expect(screen.getByRole("button", { name: "Hari sebelumnya" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hari berikutnya" })).toBeTruthy();

    expect(screen.queryByRole("button", { name: "Cari lanjutan" })).toBeNull();
    const footer = screen.getByText(/Total Masuk · 2 transaksi/).closest(".border-t-2")!;
    expect(footer.className).toContain("border-foreground");
    expect(screen.getAllByRole("button", { name: "Pencarian komprehensif" })).toHaveLength(1);

    fireEvent.click(searchButton);
    await waitFor(() => expect(screen.getByText("Cari lengkap")).toBeTruthy());
  });

  test("selecting a record opens the single-topbar detail overlay and restores list on back", async () => {
    const id = await sell(58_000, { note: "Kopi Susu Botol" });
    renderList();
    await waitFor(() => expect(screen.getAllByText("Rp58.000").length).toBeGreaterThan(0));

    const card = document.querySelector("[data-record]") as HTMLElement;
    expect(card.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(card);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Detail Transaksi" })).toBeTruthy());
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Kembali ke daftar" })).toBeNull();
    expect(screen.queryByText("Kembali ke daftar")).toBeNull();

    const tabs = screen.getByRole("tablist", { name: "Tampilan catatan" });
    expect(tabs.className).toContain("border-b");
    expect(tabs.className).toContain("border-border");
    const detailTab = within(tabs).getByRole("tab", { name: "Detail" });
    const receiptTab = within(tabs).getByRole("tab", { name: "Resi" });
    expect(detailTab.getAttribute("aria-selected")).toBe("true");
    expect(detailTab.className).toContain("border-foreground");
    expect(receiptTab.className).not.toContain("rounded");

    expect(screen.getByRole("heading", { name: "Barang" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Aksi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Jadikan Transaksi/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hapus catatan" })).toBeTruthy();
    const detailSection = screen.getByRole("heading", { name: "Pembayaran" }).closest("section")!;
    expect(detailSection.className).toContain("border-t-2");
    expect(detailSection.className).toContain("border-foreground");

    fireEvent.click(screen.getByRole("button", { name: "Sunting pembayaran" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sunting pembayaran" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Sunting pembayaran" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sunting catatan" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Sunting catatan" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Hapus catatan" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Hapus catatan riwayat?" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Hapus catatan riwayat?" })).toBeNull());

    expect(screen.queryByRole("button", { name: "Lihat resi" })).toBeNull();
    expect(screen.queryByText("Lihat resi")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Resi" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Resi" }).getAttribute("aria-selected")).toBe("true"));
    expect(screen.getByText("Cetak struk")).toBeTruthy();
    const container = document.getElementById("print-container");
    expect(container).toBeTruthy();
    expect(container?.closest(".rounded-none.border.border-border")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cetak struk" }).className).toContain("rounded-none");

    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Riwayat" })).toBeTruthy());
    expect(screen.queryByRole("heading", { name: "Detail Transaksi" })).toBeNull();
    expect((document.querySelector("[data-record]") as HTMLElement).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(screen.getAllByText("Rp58.000").length).toBeGreaterThan(0);
    expect(document.querySelector(`[data-record]`)?.getAttribute("data-record")).toBe("");
    expect(id).not.toBe("");
  });
});

describe("phone record direct route + search", () => {
  test("direct route uses global topbar title and back falls back to /records", async () => {
    const id = await sell(58_000);
    Effect.runSync(route.reset(`/records/${id}`));
    const router = createMemoryRouter(
      [
        {
          path: "/",
          Component: RouteSync,
          children: [
            {
              path: "records/:recordId",
              element: (
                <>
                  <PhoneTopbar />
                  <PhoneRecordItemPage recordId={id} />
                </>
              ),
            },
            {
              path: "records",
              element: (
                <>
                  <PhoneTopbar />
                  <div>Daftar riwayat</div>
                </>
              ),
            },
          ],
        },
      ],
      { initialEntries: [`/records/${id}`] },
    );
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Detail Transaksi" })).toBeTruthy());
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Kembali ke daftar" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/records"));
    expect(await screen.findByText("Daftar riwayat")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Riwayat" })).toBeTruthy();
  });

  test("comprehensive search is flat and navigates to a record", async () => {
    const id = await sell(58_000);
    render(
      <MemoryRouter initialEntries={["/records/search"]}>
        <Routes>
          <Route path="/records/search" element={<PhoneRecordSearchPage />} />
          <Route
            path="/records/:recordId"
            element={
              <>
                <div>Detail record</div>
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Mulai pencarian")).toBeTruthy();
    const range = screen.getByText("Rentang");
    expect(range.className).toContain("text-[10px]");
    expect(screen.getByLabelText("Cari")).toBeTruthy();
    const masuk = screen.getByRole("button", { name: "Masuk" });
    const keluar = screen.getByRole("button", { name: "Keluar" });
    expect(masuk.className).toContain("rounded-none");
    expect(masuk.className).toContain("bg-foreground");
    expect(keluar.getAttribute("aria-pressed")).toBe("false");

    fireEvent.change(screen.getByLabelText("Cari"), { target: { value: "Kopi" } });
    const result = await screen.findByRole("button", { name: /Kopi/ });
    expect(result.className).toContain("rounded-none");
    expect(result.className).toContain("border-border");
    expect(result.className).not.toContain("shadow");
    fireEvent.click(result);
    await waitFor(() => expect(screen.getByText("Detail record")).toBeTruthy());
    expect(screen.getByTestId("pathname").textContent).toMatch(/^\/records\/.+/);
    expect(id).not.toBe("");
  });
});
