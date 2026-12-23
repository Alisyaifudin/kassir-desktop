import { beforeEach, describe, expect, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import PhonePosPage from "./phone";
import PhoneRestockPage from "~/pages/Restock/phone";
import PhoneTransactionPage from "~/pages/Transaction/phone";
import { PhoneProductPeek } from "~/components/cart/phone/PhoneProductPeek";

const seed = {
  products: [{ name: "Kopi", price: 10_000, stock: 15, capital: 6_000 }],
  extras: [{ name: "Ongkir", value: 2_000 }],
  customers: [{ name: "Siti", phone: "0811" }],
  suppliers: [{ name: "Pemasok A", note: "" }],
};

beforeEach(async () => {
  await freshTill(seed);
});

function renderPhone(Page: () => React.ReactNode, entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="*" element={<Page />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function addKopi() {
  const search = screen.getByRole("searchbox", {
    name: /Cari barang atau kombo|Cari barang untuk dibeli/i,
  });
  fireEvent.change(search, { target: { value: "Kopi" } });
  const result = await screen.findByRole("button", { name: /Tambah Kopi$/ });
  fireEvent.click(result);
  await waitFor(() => expect(screen.getByText(/Keranjang/)).toBeTruthy());
}

describe("phone POS", () => {
  test("empty state -> search add -> Lanjut skips extras to payment fields", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());

    await addKopi();
    const lanjut = screen.getByRole("button", { name: "Lanjut" }) as HTMLButtonElement;
    expect(lanjut.disabled).toBe(false);
    fireEvent.click(lanjut);

    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
    expect(
      (screen.getByRole("button", { name: "Bayar" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByLabelText("Metode")).toBeTruthy();
    expect(screen.getByLabelText("Sumber dana")).toBeTruthy();
    expect(screen.getByLabelText("Pembulatan (opsional)")).toBeTruthy();

    // Tambahan stays available as an optional tab and still moves on to payment.
    fireEvent.click(screen.getByRole("button", { name: /Tambahan/ }));
    await waitFor(() => expect(screen.getByText("Belum ada biaya tambahan")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Manual" }));
    await waitFor(() => expect(screen.getByLabelText("Nama")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
  });

  test("tab bar has no new-tab button or X; Tab baru lives only in the tab sheet", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    if (screen.queryByRole("button", { name: /Tab transaksi \(/ }) === null) {
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: /Tab transaksi \(/ })).not.toBeNull(),
      );
    }
    const selector = screen.getByRole("button", { name: /Tab transaksi \(\d+ tab\)/ });
    expect(screen.queryByRole("button", { name: "Draft baru" })).toBeNull();
    expect(screen.queryByTitle("Draft baru")).toBeNull();
    expect(selector.querySelector(".lucide-chevron-down")).toBeTruthy();
    expect(selector.querySelector(".lucide-x")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tab baru" })).toBeNull();
    const beforeLabel = selector.getAttribute("aria-label") ?? "";
    expect(beforeLabel).toMatch(/Tab transaksi \(\d+ tab\)/);

    fireEvent.click(selector);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tab transaksi" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tab baru" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Hapus / })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Tab transaksi" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: /Tab transaksi \(/ }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tab transaksi" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Tab transaksi" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: /Tab transaksi \(/ }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tab transaksi" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tab baru" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Tab transaksi" })).toBeNull());
    let afterLabel = beforeLabel;
    await waitFor(() => {
      const current = screen.getByRole("button", { name: /Tab transaksi \(\d+ tab\)/ });
      afterLabel = current.getAttribute("aria-label") ?? "";
      expect(afterLabel).not.toBe(beforeLabel);
    });

    fireEvent.click(screen.getByRole("button", { name: afterLabel }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tab transaksi" })).toBeTruthy());
    fireEvent.click(screen.getAllByRole("button", { name: /^Hapus / })[0]!);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Hapus transaksi?" })).toBeTruthy(),
    );
  });

  test("search result row is add-only and only the cart image opens the product peek", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    const search = screen.getByRole("searchbox", { name: /Cari barang atau kombo/i });
    fireEvent.change(search, { target: { value: "Kopi" } });
    const add = await screen.findByRole("button", { name: "Tambah Kopi" });
    expect(screen.queryByRole("button", { name: "Lihat gambar Kopi" })).toBeNull();
    fireEvent.click(add);
    const imageTrigger = await screen.findByRole("button", { name: "Lihat gambar Kopi" });
    expect(screen.queryByRole("button", { name: "Lihat detail Kopi" })).toBeNull();
    const name = screen.getByRole("heading", { name: "Kopi" });
    fireEvent.click(name);
    expect(screen.queryByRole("button", { name: "Tutup" })).toBeNull();

    fireEvent.click(imageTrigger);
    await waitFor(() => expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy());
    // No product image in this seed: the dialog is Detail-only, no tab strip.
    expect(screen.queryByRole("tab", { name: "Gambar" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Detail" })).toBeNull();
    expect(await screen.findByRole("link", { name: "Buka detail produk" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Tutup" })).toBeNull());
  });

  test("peek shows Gambar and Detail tabs when a cover image exists", () => {
    const view = render(
      <PhoneProductPeek
        target={{
          tab: "gambar",
          productId: null,
          listingId: null,
          cover: { name: "kopi.png", mime: "image/png" },
          name: "Kopi",
          combo: null,
        }}
        onClose={() => undefined}
      />,
    );
    const tablist = screen.getByRole("tablist", { name: "Tampilan produk" });
    expect(tablist.className).toContain("border-border");
    expect(tablist.className).not.toContain("border-foreground");
    const activeTab = screen.getByRole("tab", { name: "Gambar" });
    expect(activeTab.className).toContain("border-foreground");
    expect(screen.getByRole("tab", { name: "Detail" })).toBeTruthy();
    view.unmount();
  });

  test("line edit opens discount sub-view, back keeps edits, discounts update live", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    await addKopi();

    fireEvent.click(screen.getByRole("button", { name: "Ubah baris 1" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    expect(screen.queryByRole("group", { name: "Diskon 1" })).toBeNull();

    const name = screen.getByLabelText("Nama");
    fireEvent.change(name, { target: { value: "Kopi Susu" } });
    fireEvent.blur(name);
    await waitFor(() => expect(screen.getAllByText(/Kopi Susu/).length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole("button", { name: "Tambah diskon" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Kembali ke ubah baris" })).toBeTruthy(),
    );
    expect(screen.getByRole("heading", { name: "Diskon" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Tambah diskon" })).toBeTruthy();
    expect(screen.getByLabelText("Nilai diskon 1")).toBeTruthy();
    expect(screen.getByLabelText("Jenis diskon 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah diskon" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus diskon 1" })).toBeNull();
    expect(screen.getByText("Isi baris kosong untuk menambah diskon berikutnya.")).toBeTruthy();
    expect(screen.getByText("Diskon dihitung berurutan dari harga jual.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kembali" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Selesai" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hapus baris" })).toBeNull();

    const first = screen.getByLabelText("Nilai diskon 1");
    fireEvent.change(first, { target: { value: "10" } });
    await waitFor(() => expect(screen.getAllByText("-Rp1.000").length).toBeGreaterThan(0));
    expect(screen.getByRole("group", { name: "Diskon 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hapus diskon 1" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Hapus diskon/ })).toHaveLength(1);
    expect(screen.getByRole("group", { name: "Tambah diskon" })).toBeTruthy();
    expect(screen.getByLabelText("Nilai diskon 2")).toBeTruthy();
    expect(screen.getAllByText("Rp9.000").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Nilai diskon 2"), { target: { value: "20" } });
    await waitFor(() => expect(screen.getAllByText("-Rp1.800").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Rp7.200").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("group", { name: /^Diskon \d+$/ })).toHaveLength(2);
    expect(screen.getAllByRole("group", { name: "Tambah diskon" })).toHaveLength(1);
    expect(screen.getByLabelText("Nilai diskon 3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah diskon" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hapus diskon 1" }));
    await waitFor(() => expect(screen.getAllByRole("group", { name: /^Diskon \d+$/ })).toHaveLength(1));
    await waitFor(() => expect(screen.getAllByText("Rp8.000").length).toBeGreaterThan(0));
    expect(screen.getByRole("group", { name: "Tambah diskon" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Hapus diskon 1" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByRole("button", { name: /Hapus diskon/ })).toBeNull();
    expect(screen.getAllByRole("group", { name: "Tambah diskon" })).toHaveLength(1);
    expect(screen.getByLabelText("Nilai diskon 1")).toHaveProperty("value", "");

    fireEvent.change(screen.getByLabelText("Nilai diskon 1"), { target: { value: "5" } });
    await waitFor(() => expect(screen.getAllByText("-Rp500").length).toBeGreaterThan(0));
    expect(screen.getByRole("group", { name: "Diskon 1" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Tambah diskon" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Kembali ke ubah baris" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    expect(screen.getByLabelText("Nama")).toHaveProperty("value", "Kopi Susu");
    expect(screen.getByRole("button", { name: /Diskon -Rp500/ })).toBeTruthy();
  });

  test("discount view closes whole sheet via X, Selesai, scrim, and swipe", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    await addKopi();

    const openEdit = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ubah baris 1" }));
      await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    };
    const openDiscount = async () => {
      await openEdit();
      fireEvent.click(screen.getByRole("button", { name: "Tambah diskon" }));
      await waitFor(() => expect(screen.getByRole("heading", { name: "Diskon" })).toBeTruthy());
    };
    const expectClosed = async () => {
      await waitFor(() => expect(screen.queryByRole("button", { name: "Tutup" })).toBeNull());
    };

    await openEdit();
    const editTitle = screen.getByRole("heading", { name: "Ubah baris" });
    fireEvent.pointerDown(editTitle, { pointerId: 2, clientX: 20, clientY: 100, pointerType: "touch" });
    fireEvent.pointerMove(editTitle, { pointerId: 2, clientX: 20, clientY: 220, pointerType: "touch" });
    fireEvent.pointerUp(editTitle, { pointerId: 2, clientX: 20, clientY: 220, pointerType: "touch" });
    await expectClosed();

    await openDiscount();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    await expectClosed();
    await openEdit();
    expect(screen.queryByRole("group", { name: "Diskon 1" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tambah diskon" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Diskon" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
    await expectClosed();

    await openDiscount();
    const overlay = document.querySelector('[class~="bg-black/50"]');
    expect(overlay).toBeTruthy();
    fireEvent.pointerDown(overlay as Element, { pointerId: 9, clientX: 10, clientY: 10 });
    await expectClosed();

    await openDiscount();
    const title = screen.getByRole("heading", { name: "Diskon" });
    fireEvent.pointerDown(title, { pointerId: 3, clientX: 20, clientY: 100, pointerType: "touch" });
    fireEvent.pointerMove(title, { pointerId: 3, clientX: 20, clientY: 220, pointerType: "touch" });
    fireEvent.pointerUp(title, { pointerId: 3, clientX: 20, clientY: 220, pointerType: "touch" });
    await expectClosed();
    await openEdit();
    expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy();
  });

  test("scrolled body does not trigger swipe close", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    await addKopi();
    fireEvent.click(screen.getByRole("button", { name: "Ubah baris 1" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    const body = document.querySelector(".overscroll-contain") as HTMLElement;
    body.scrollTop = 120;
    const helper = screen.getByText(/Jumlah isi per satuan/);
    fireEvent.pointerDown(helper, { pointerId: 4, clientX: 20, clientY: 100, pointerType: "touch" });
    fireEvent.pointerMove(helper, { pointerId: 4, clientX: 20, clientY: 260, pointerType: "touch" });
    fireEvent.pointerUp(helper, { pointerId: 4, clientX: 20, clientY: 260, pointerType: "touch" });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy();
  });

  test("neutral borders use border-border while active and destructive states stay strong", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    const search = screen.getByRole("searchbox", { name: /Cari barang atau kombo/i });
    const searchRow = search.parentElement!;
    expect(searchRow.className).toContain("border-border");
    expect(searchRow.className).not.toContain("border-foreground");
    const manual = screen.getByRole("button", { name: "Manual" });
    expect(manual.className).toContain("border-border");
    expect(manual.className).not.toContain("border-foreground");

    fireEvent.change(search, { target: { value: "Kopi" } });
    const result = await screen.findByRole("button", { name: "Tambah Kopi" });
    expect(result.className).toContain("border-border");
    expect(result.className).not.toContain("border-foreground");
    fireEvent.click(result);
    await waitFor(() => expect(screen.getByText(/Keranjang/)).toBeTruthy());

    const line = await screen.findByRole("article", { name: /Baris 1: Kopi/ });
    expect(line.className).toContain("border-border");
    expect(line.className).not.toContain("border-foreground");
    const preview = screen.getByRole("button", { name: "Lihat gambar Kopi" });
    expect(preview.className).toContain("border-border");
    expect(preview.className).not.toContain("border-foreground");
    const edit = screen.getByRole("button", { name: "Ubah baris 1" });
    expect(edit.className).toContain("border-border");
    expect(edit.className).not.toContain("border-foreground");
    const stepper = screen.getByRole("group", { name: "Baris 1" });
    expect(stepper.className).toContain("border-border");
    expect(stepper.className).not.toContain("border-foreground");
    const trash = screen.getByRole("button", { name: "Hapus baris 1" });
    expect(trash.className).toContain("border-destructive");
    expect(trash.className).not.toContain("border-border");
    const activeStage = screen
      .getAllByRole("button")
      .find((button) => button.getAttribute("aria-current") === "step")!;
    expect(activeStage.className).toContain("border-foreground");
  });

  test("cart trash opens delete confirmation; cancel paths keep line, confirm removes", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    await addKopi();

    const trash = screen.getByRole("button", { name: "Hapus baris 1" });
    const line = () => screen.queryByRole("article", { name: /Baris 1: Kopi/ });
    const settle = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    };
    const openAlert = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Hapus baris 1" }));
      await settle();
      expect(screen.getByRole("heading", { name: "Hapus barang?" })).toBeTruthy();
      expect(screen.getByText("Konfirmasi sebelum menghapus")).toBeTruthy();
      expect(screen.getByText("Barang ini akan dihapus dari keranjang.")).toBeTruthy();
      const alert = within(screen.getByRole("dialog"));
      expect(alert.getByText("Tindakan ini tidak bisa dibatalkan.")).toBeTruthy();
      expect(alert.getByText("Kopi")).toBeTruthy();
      expect(alert.getByText("Tanpa kode")).toBeTruthy();
      expect(alert.getByText("1 barang")).toBeTruthy();
      expect(alert.getByText("Rp10.000")).toBeTruthy();
    };
    const alertClosed = async () => {
      await settle();
      expect(screen.queryByRole("heading", { name: "Hapus barang?" })).toBeNull();
      expect(line()).toBeTruthy();
      expect(document.activeElement).toBe(trash);
    };

    await openAlert();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    await alertClosed();

    await openAlert();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    await alertClosed();

    await openAlert();
    const overlay = document.querySelector('[class~="bg-black/50"]');
    expect(overlay).toBeTruthy();
    fireEvent.pointerDown(overlay as Element, { pointerId: 11, clientX: 10, clientY: 10 });
    await alertClosed();

    await openAlert();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", code: "Escape" });
    await alertClosed();

    await openAlert();
    const heading = screen.getByRole("heading", { name: "Hapus barang?" });
    fireEvent.pointerDown(heading, { pointerId: 12, clientX: 20, clientY: 100, pointerType: "touch" });
    fireEvent.pointerMove(heading, { pointerId: 12, clientX: 20, clientY: 220, pointerType: "touch" });
    fireEvent.pointerUp(heading, { pointerId: 12, clientX: 20, clientY: 220, pointerType: "touch" });
    await alertClosed();

    await openAlert();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    await settle();
    expect(line()).toBeNull();
    expect(screen.getByText("Belum ada barang")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Hapus barang?" })).toBeNull();
  });

  test("edit sheet Hapus baris still deletes without the cart guard", async () => {
    renderPhone(PhonePosPage, "/pos");
    await waitFor(() => expect(screen.getByText("Belum ada barang")).toBeTruthy());
    await addKopi();
    fireEvent.click(screen.getByRole("button", { name: "Ubah baris 1" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Hapus baris" }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByRole("article", { name: /Baris 1: Kopi/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Hapus barang?" })).toBeNull();
  });

  test("payment with a tender submits and opens the complete sheet", async () => {
    renderPhone(PhonePosPage, "/pos?stage=payment");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
    let draftId = "";
    await waitFor(async () => {
      const drafts = await Effect.runPromise(tillService().transaction.get.drafts("incoming"));
      draftId = drafts[0]?.id ?? "";
      expect(draftId).not.toBe("");
    });
    await act(async () => {
      await Effect.runPromise(
        tillService().transaction.listings.set(draftId, [
          {
            id: "l1",
            listingId: null,
            name: "Kopi",
            code: "",
            unit: 1,
            price: 10_000,
            qty: 1,
            discounts: [],
          },
        ]),
      );
      await Effect.runPromise(
        tillService().transaction.methods.set(draftId, [
          { id: "m1", methodId: "1000", value: 10_000 },
        ]),
      );
    });
    const bayar = (await screen.findByRole("button", { name: "Bayar" })) as HTMLButtonElement;
    await waitFor(() => expect(bayar.disabled).toBe(false));
    const paySection = screen.getByRole("heading", { name: "Pembayaran" }).closest("section")!;
    expect(paySection.className).toContain("border-border");
    expect(paySection.className).not.toContain("border-foreground");
    expect(paySection.querySelector(".border-t-2.border-foreground")).toBeTruthy();
    const metode = screen.getByLabelText("Metode");
    expect(metode.className).toContain("border-border");
    expect(metode.className).not.toContain("border-foreground");
    const footer = screen.getByLabelText("Langkah transaksi");
    expect(footer.className).toContain("border-t-2");
    expect(footer.className).toContain("border-foreground");
    const summary = screen.getByLabelText("Ringkasan pembayaran");
    expect(summary.className).toContain("border-t-2");
    expect(summary.className).toContain("border-foreground");
    const activeStage = screen
      .getAllByRole("button")
      .find((button) => button.getAttribute("aria-current") === "step")!;
    expect(activeStage.className).toContain("border-foreground");
    const amount = screen.getByLabelText("Jumlah bayar metode 1") as HTMLInputElement;
    expect(amount.parentElement!.className).toContain("border-border");
    expect(amount.parentElement!.className).not.toContain("border-foreground");
    act(() => amount.focus());
    expect(document.activeElement).toBe(amount);
    expect(amount.selectionStart).toBe(0);
    expect(amount.selectionEnd).toBe(amount.value.length);
    amount.setSelectionRange(1, 1);
    fireEvent.click(amount);
    expect(amount.selectionStart).toBe(0);
    expect(amount.selectionEnd).toBe(amount.value.length);
    fireEvent.pointerUp(amount);
    amount.setSelectionRange(2, 2);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(amount.selectionStart).toBe(0);
    expect(amount.selectionEnd).toBe(amount.value.length);
    fireEvent.click(bayar);
    await waitFor(() => expect(screen.getByText("Pembayaran berhasil")).toBeTruthy());
  });
});

describe("phone Restock", () => {
  test("listing, extras, payment with kredit visible", async () => {
    renderPhone(PhoneRestockPage, "/restock");
    await waitFor(() => expect(screen.getByText("Belum ada barang dibeli")).toBeTruthy());
    await addKopi();
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    await waitFor(() => expect(screen.getByText("Belum ada biaya tambahan")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Kredit" })).toBeTruthy();
    expect(screen.getByText("Info pembelian")).toBeTruthy();
  });

  test("purchase inline diskon opens the discount view directly", async () => {
    renderPhone(PhoneRestockPage, "/restock");
    await waitFor(() => expect(screen.getByText("Belum ada barang dibeli")).toBeTruthy());
    await addKopi();
    fireEvent.click(screen.getByRole("button", { name: /Tambah diskon/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Kembali ke ubah baris" })).toBeTruthy(),
    );
    expect(screen.getByRole("heading", { name: "Diskon" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Tambah diskon" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah diskon" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke ubah baris" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ubah baris" })).toBeTruthy());
    expect(screen.getAllByText("Harga Beli").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Tambah diskon" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Diskon" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Tutup" })).toBeNull());
  });

  test("purchase cart trash uses the same confirmation guard", async () => {
    renderPhone(PhoneRestockPage, "/restock");
    await waitFor(() => expect(screen.getByText("Belum ada barang dibeli")).toBeTruthy());
    await addKopi();
    fireEvent.click(screen.getByRole("button", { name: "Hapus baris 1" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Hapus barang?" })).toBeTruthy());
    const alert = within(screen.getByRole("dialog"));
    expect(alert.getByText("Kopi")).toBeTruthy();
    expect(alert.getByText("1 barang")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Hapus barang?" })).toBeNull());
    expect(screen.getByRole("article", { name: /Baris 1: Kopi/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hapus baris 1" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Hapus barang?" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    await waitFor(() => expect(screen.getByText("Belum ada barang dibeli")).toBeTruthy());
  });
});

describe("phone Transaction", () => {
  test("fills a line and shows a live total", async () => {
    renderPhone(PhoneTransactionPage, "/transaction");
    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "Jenis transaksi" })).toBeTruthy());
    expect(screen.queryByText("Belum ada baris")).toBeNull();
    const line = await screen.findByRole("group", { name: "Baris transaksi 1" });
    const name = within(line).getByLabelText("Nama");
    fireEvent.change(name, { target: { value: "Ongkos kirim" } });
    fireEvent.blur(name);
    await waitFor(() => expect(screen.getByText("1 baris")).toBeTruthy());
    const nilai = within(line).getByLabelText("Nilai");
    fireEvent.change(nilai, { target: { value: "25000" } });
    await waitFor(() => expect(screen.getAllByText("Rp25.000").length).toBeGreaterThan(0));
  });
});
