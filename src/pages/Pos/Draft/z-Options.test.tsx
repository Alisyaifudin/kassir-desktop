import { afterAll, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Stream } from "effect";
import { MemoryRouter } from "react-router";
import { pageCache } from "~/components/page-data";
import type { Draft } from "~/services/transaction";

const { Options } = await import("./z-Options");

afterAll(() => {
  pageCache.clear();
});
const { pageData } = await import("../data");

function draft(paidAt: number | null): Draft {
  return {
    id: "d1",
    order: 0,
    flag: 0,
    title: "Kopi",
    mode: "incoming",
    fix: 0,
    note: "",
    customerId: null,
    customerName: "",
    customerPhone: "",
    paidAt,
    supplierId: null,
    supplierName: "",
    rounding: 0,
    listings: [],
    extras: [],
    methods: [],
    images: [],
  };
}

function renderOptions(paidAt: number | null = null) {
  render(
    <MemoryRouter>
      <pageData.Provider
        sources={{
          drafts: Stream.never,
          methods: Stream.never,
          customers: Stream.make([]),
          extras: Stream.never,
        }}
      >
        <Options draft={draft(paidAt)} onStore={() => {}} />
      </pageData.Provider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByLabelText("Opsi transaksi"));
}

describe("Options dialog", () => {
  test("the form opens without an inline wheel and keeps its sections", async () => {
    renderOptions(null);

    expect(await screen.findByText("Opsi transaksi")).toBeTruthy();
    expect(screen.getByText("Waktu pembayaran")).toBeTruthy();
    expect(screen.getByPlaceholderText("Catatan penjualan...")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Waktu" })).toBeNull();
  });

  test("a saved manual time shows its summary and opens the picker", async () => {
    const paidAt = new Date(2026, 11, 28, 16, 1, 12).getTime();
    renderOptions(paidAt);

    const summary = await screen.findByRole("button", { name: /Ubah/ });
    expect(summary.textContent).toContain("28 Desember 2026");

    fireEvent.click(summary);
    expect(await screen.findByRole("group", { name: "Waktu" })).toBeTruthy();
    // The picker view replaces the form instead of rendering inline.
    expect(screen.queryByPlaceholderText("Catatan penjualan...")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Waktu" })).toBeNull());
    expect(screen.getByPlaceholderText("Catatan penjualan...")).toBeTruthy();
  });
});
