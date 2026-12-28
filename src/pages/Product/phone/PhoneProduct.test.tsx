import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Effect } from "effect";
import { realModule } from "../../../../test/real-modules";
import { freshTill, tillService } from "~/integration/till-harness";
import { PhoneProductsPage } from "./PhonePage";
import { PhoneDetailPage } from "../Detail/phone/PhoneDetailPage";
import { PhoneInfoPage } from "../Detail/Info/phone/PhoneInfoPage";
import { PhoneHistoryPage } from "../Detail/Info/phone/PhoneHistoryPage";

const { image } = realModule("~/lib/image");
const loadImage = spyOn(image, "load").mockImplementation((name: string) =>
  Effect.succeed(`blob:${name}`),
);

afterAll(() => {
  loadImage.mockRestore();
});

const seed = {
  products: [
    { name: "Kopi Susu", price: 18_000, stock: 36, capital: 12_000, code: "KOPI-1" },
  ],
};

let testDb: Awaited<ReturnType<typeof freshTill>>["db"];
let testStorage: Awaited<ReturnType<typeof freshTill>>["storage"];

beforeEach(async () => {
  const fresh = await freshTill(seed);
  testDb = fresh.db;
  testStorage = fresh.storage;
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="pathname">{location.pathname}</output>;
}

function renderList(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/products"
          element={
            <>
              <PhoneProductsPage />
              <LocationProbe />
            </>
          }
        />
        <Route
          path="/products/new"
          element={
            <>
              <div>Produk baru</div>
              <LocationProbe />
            </>
          }
        />
        <Route
          path="/products/:id"
          element={
            <>
              <div>Detail produk</div>
              <LocationProbe />
            </>
          }
        />
        <Route path="*" element={<PhoneProductsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderDetail(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/products/:id" element={<PhoneDetailPage />}>
          <Route index element={<PhoneInfoPage />} />
          <Route path="history" element={<PhoneHistoryPage />} />
          <Route path="image" element={<div>Panel gambar</div>} />
          <Route path="performance" element={<div>Panel performa</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

async function productId(): Promise<string> {
  const products = await Effect.runPromise(tillService().product.get.all());
  const product = products[0];
  if (product === undefined) throw new Error("seeded product missing");
  return product.id;
}

async function productFull(id: string) {
  return Effect.runPromise(tillService().product.get.byId(id));
}

async function submitSale(id: string, price: number) {
  const svc = tillService();
  const product = await productFull(id);
  const listing = product.listings[0]!;
  const draftId = await Effect.runPromise(svc.transaction.add.new("incoming"));
  await Effect.runPromise(
    svc.transaction.listings.set(draftId, [
      {
        id: "l1",
        listingId: listing.id,
        name: product.name,
        code: listing.code ?? "",
        kind: listing.kind ?? "",
        unit: listing.unit,
        price,
        qty: 1,
        discounts: [],
      },
    ]),
  );
  await Effect.runPromise(
    svc.transaction.methods.set(draftId, [{ id: "m1", methodId: "1000", value: price }]),
  );
  await Effect.runPromise(svc.transaction.submit(draftId, { cashier: "Raisya" }));
}

describe("phone product list", () => {
  test("has no view toggle and renders cards even with view=table", async () => {
    renderList("/products?view=table");
    await waitFor(() => expect(screen.getByText("Kopi Susu")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Tampilan grid" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tampilan tabel" })).toBeNull();
    expect(screen.queryByText("Tabel diringkas jadi kartu di ponsel")).toBeNull();
    expect(screen.getByText("1 produk")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Daftar produk" });
    expect(within(list).getByRole("link", { name: "Buka Kopi Susu" })).toBeTruthy();
    const item = list.querySelector("li[data-product-id]") as HTMLElement;
    const thumb = item.querySelector("article > span") as HTMLElement;
    expect(thumb.className).toContain("rounded-none");
    expect(thumb.className).toContain("border-border");
    expect(thumb.className).toContain("bg-muted/40");
    expect(thumb.textContent).toBe("KS");
    expect(thumb.querySelector("svg")).toBeNull();
    expect(thumb.querySelector("img")).toBeNull();
  });

  test("renders the product cover image when available", async () => {
    const id = await productId();
    await Effect.runPromise(
      tillService().product.set.image.add(id, { name: "kopi.png", mime: "image/png" }),
    );
    renderList("/products");
    await waitFor(() => expect(screen.getByText("Kopi Susu")).toBeTruthy());
    const item = document.querySelector("li[data-product-id]") as HTMLElement;
    await waitFor(() => expect(item.querySelector("img")).toBeTruthy());
    const img = item.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("blob:kopi.png");
    expect(img.getAttribute("draggable")).toBe("false");
    expect(img.className).toContain("size-full");
    expect(img.className).toContain("object-cover");
    expect(within(item).queryByText("KS")).toBeNull();
  });

  test("admin gets a 56px bottom-right FAB with list clearance and no bottom bar", async () => {
    renderList("/products");
    await waitFor(() => expect(screen.getByText("Kopi Susu")).toBeTruthy());
    const fab = screen.getByRole("link", { name: "Tambah produk" });
    expect(fab.getAttribute("href")).toBe("/products/new");
    expect(fab.getAttribute("title")).toBe("Tambah produk");
    expect(fab.className).toContain("absolute");
    expect(fab.className).toContain("right-3");
    expect(fab.className).toContain("bottom-3");
    expect(fab.className).toContain("z-20");
    expect(fab.className).toContain("size-14");
    expect(fab.className).toContain("rounded-full");
    expect(fab.className).not.toContain("rounded-none");
    expect(fab.className).toContain("bg-foreground");
    expect(fab.className).toContain("border-foreground");
    expect(fab.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByText("Tambah produk")).toBeNull();

    const main = fab.closest("main")!;
    expect(main.className).toContain("relative");
    const scroll = main.querySelector(".overflow-y-auto");
    expect(scroll?.className).toContain("pb-20");
    expect(main.querySelector(".shrink-0.border-t")).toBeNull();

    fireEvent.click(fab);
    await waitFor(() => expect(screen.getByText("Produk baru")).toBeTruthy());
    expect(screen.getByTestId("pathname").textContent).toBe("/products/new");
  });

  test("non-admin does not get the FAB", async () => {
    testStorage.entries.set("user", { id: "c1", name: "Raisya", role: "user" });
    renderList("/products");
    await waitFor(() => expect(screen.getByText("Kopi Susu")).toBeTruthy());
    expect(screen.queryByRole("link", { name: "Tambah produk" })).toBeNull();
    expect(screen.queryByText("Tambah produk")).toBeNull();
  });

  test("card text is selectable and only the ExternalLink button opens detail", async () => {
    renderList("/products");
    await waitFor(() => expect(screen.getByText("Kopi Susu")).toBeTruthy());
    const name = screen.getByText("Kopi Susu");
    const list = screen.getByRole("list", { name: "Daftar produk" });
    const item = list.querySelector("li[data-product-id]") as HTMLElement;
    expect(name.closest("a")).toBeNull();
    expect(name.closest(".select-none")).toBeNull();
    expect(item.querySelector("article")?.className).not.toContain("cursor-pointer");

    const links = within(item).getAllByRole("link");
    expect(links).toHaveLength(1);
    const open = links[0]!;
    expect(open.getAttribute("aria-label")).toBe("Buka Kopi Susu");
    expect(open.getAttribute("title")).toBe("Buka detail");
    expect(open.className).not.toContain("border");

    fireEvent.click(name);
    fireEvent.click(item.querySelector("article") as HTMLElement);
    expect(screen.getByTestId("pathname").textContent).toBe("/products");
    expect(screen.queryByText("Detail produk")).toBeNull();

    fireEvent.click(open);
    await waitFor(() => expect(screen.getByText("Detail produk")).toBeTruthy());
    expect(screen.getByTestId("pathname").textContent).toMatch(/^\/products\/.+/);
  });
});

describe("phone product detail", () => {
  test("shows four flat tabs, flat sections, and Kalkulasi ulang in Stok", async () => {
    const id = await productId();
    const svc = tillService();
    const original = svc.product.stock.recalculate;
    let calls = 0;
    svc.product.stock.recalculate = (productId: string) => {
      calls += 1;
      return original(productId);
    };

    renderDetail(`/products/${id}`);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Kopi Susu" })).toBeTruthy());

    const nav = screen.getByRole("navigation", { name: "Bagian produk" });
    expect(nav.className).toContain("border-border");
    expect(nav.className).not.toContain("border-foreground");
    const tabs = within(nav).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      "Info",
      "Riwayat",
      "Gambar",
      "Performa",
    ]);
    const activeInfo = within(nav).getByRole("link", { name: "Info" });
    expect(activeInfo.getAttribute("aria-current")).toBe("page");
    expect(activeInfo.className).toContain("border-foreground");

    // Flattened sections: no rounded section cards or nested lot cards.
    expect(document.querySelectorAll("section.rounded-2xl")).toHaveLength(0);
    const stok = screen.getByRole("heading", { name: "Stok" }).closest("section");
    expect(stok).toBeTruthy();
    expect(stok?.className).not.toContain("rounded-2xl");
    const lotLabel = screen.getByText("Lot stok");
    expect(lotLabel.closest(".rounded-xl")).toBeNull();
    expect(screen.getByText(/Total 36 pcs · Rata-rata modal 12\.000/)).toBeTruthy();
    expect(screen.getByText("Nilai Rp432.000")).toBeTruthy();

    expect(document.querySelector(".divide-y-2.divide-foreground")).toBeTruthy();
    expect(document.querySelector("form .divide-border")).toBeTruthy();
    const stokInfo = screen.getByRole("button", { name: "Info Stok" });
    expect(stokInfo.className).toContain("border-0");
    const listingInfo = screen.getByRole("button", { name: "Info Listing" });
    expect(listingInfo.className).toContain("border-0");
    const namaProduk = screen.getByLabelText("Nama produk");
    expect(namaProduk.className).toContain("rounded-none");
    expect(namaProduk.className).toContain("border-border");
    expect(namaProduk.className).toContain("shadow-none");
    const kodeListing = screen.getByPlaceholderText("Barcode / QR / SKU");
    expect(kodeListing.className).toContain("rounded-none");
    expect(kodeListing.className).toContain("border-border");
    expect(kodeListing.className).toContain("shadow-none");
    const listingSection = screen.getByRole("heading", { name: "Listing" }).closest("section")!;
    const tambahListing = within(listingSection).getByRole("button", { name: /Tambah/ });
    expect(tambahListing.className).toContain("rounded-none");
    expect(tambahListing.className).toContain("border-border");
    expect(tambahListing.className).toContain("shadow-none");
    const undo = screen.getByRole("button", { name: "Urungkan" });
    expect(undo.className).toContain("rounded-none");
    expect(undo.className).toContain("border-border");
    const hapusProduk = screen.getByRole("button", { name: "Hapus produk" });
    expect(hapusProduk.className).toContain("rounded-none");
    expect(hapusProduk.className).toContain("border-destructive");
    const simpanProduk = screen.getByRole("button", { name: "Simpan" });
    expect(simpanProduk.className).toContain("rounded-none");
    const recalc = screen.getByRole("button", { name: /Kalkulasi ulang/ });
    expect(recalc.getAttribute("title")).toBe("Hitung ulang stok dari seluruh riwayat produk");
    expect(recalc.className).toContain("border-border");
    expect(recalc.className).not.toContain("border-foreground");
    const tambahLot = screen.getByRole("button", { name: /Tambah lot/ });
    expect(tambahLot).toBeTruthy();
    expect(tambahLot.className).toContain("border-border");
    expect(screen.queryByRole("button", { name: /Hitung ulang stok/ })).toBeNull();
    fireEvent.click(recalc);
    await waitFor(() => expect(calls).toBe(1));
  });

  test("Riwayat tab renders flat history with filters, record link, and no recalc", async () => {
    const id = await productId();
    const svc = tillService();
    await Effect.runPromise(svc.product.stock.receive(id, { value: 2, capital: 12_000 }));
    await Effect.runPromise(svc.product.stock.consume(id, { value: 1, note: "rusak" }));
    await submitSale(id, 18_000);

    renderDetail(`/products/${id}/history`);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Kopi Susu" })).toBeTruthy());
    const nav = screen.getByRole("navigation", { name: "Bagian produk" });
    expect(within(nav).getByRole("link", { name: "Riwayat" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.queryByRole("heading", { name: "Riwayat" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Hitung ulang stok/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Kalkulasi ulang/ })).toBeNull();

    const filter = screen.getByRole("group", { name: "Saring riwayat stok" });
    expect(filter.className).toContain("border-border");
    expect(filter.className).toContain("divide-border");
    expect(filter.className).not.toContain("border-foreground");
    expect(filter.className).not.toContain("divide-foreground");
    const all = screen.getByRole("button", { name: "Semua" });
    expect(all.getAttribute("aria-pressed")).toBe("true");
    expect(all.className).toContain("bg-foreground");
    expect(await screen.findByRole("link", { name: "Buka catatan" })).toBeTruthy();
    expect(screen.getAllByText(/Modal 12\.000/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Stok akhir:/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Masuk" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Masuk" }).getAttribute("aria-pressed")).toBe(
        "true",
      ),
    );
    await waitFor(() => expect(screen.queryByRole("link", { name: "Buka catatan" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Keluar" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Buka catatan" })).toBeTruthy());
  });

  test("Riwayat pagination loads more and finishes", async () => {
    const id = await productId();
    const product = await productFull(id);
    const stock = product.stocks[0]!;
    const base = Date.now() - 100_000;
    for (let index = 0; index < 21; index += 1) {
      testDb
        .query(
          `INSERT INTO product_events (
            product_event_id, product_event_created_at, product_event_sync_at,
            product_event_value, product_event_capital, product_event_note,
            product_id, stock_id, record_id
          ) VALUES (?, ?, NULL, ?, ?, '', ?, ?, NULL)`,
        )
        .run(`evt-${index}`, base + index * 1000, 1, 12_000, id, stock.id);
    }
    renderDetail(`/products/${id}/history`);
    const more = (await screen.findByRole("button", {
      name: "Muat lebih banyak",
    })) as HTMLButtonElement;
    await waitFor(() => expect(more.disabled).toBe(false));
    fireEvent.click(more);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Muat lebih banyak" })).toBeNull(),
    );
    expect(screen.getByText(/Menampilkan \d+ pergerakan/)).toBeTruthy();
  }, 30_000);
});
