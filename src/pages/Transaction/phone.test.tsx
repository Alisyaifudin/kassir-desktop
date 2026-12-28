import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { freshTill } from "~/integration/till-harness";
import PhoneTransactionPage from "./phone";

beforeEach(async () => {
  await freshTill();
});

function renderTransaction() {
  return render(
    <MemoryRouter initialEntries={["/transaction"]}>
      <Routes>
        <Route path="*" element={<PhoneTransactionPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function ready() {
  renderTransaction();
  await waitFor(() => expect(screen.getByRole("radiogroup", { name: "Jenis transaksi" })).toBeTruthy());
  await waitFor(() => expect(screen.getByRole("group", { name: "Baris transaksi 1" })).toBeTruthy());
}

function stageButton(name: "Entri" | "Pembayaran") {
  return screen.getByRole("button", { name: new RegExp(`\\d ${name}$`) });
}

function activeStage() {
  return screen
    .getAllByRole("button")
    .find((button) => button.getAttribute("aria-current") === "step");
}

function entryGroup(index: number) {
  return screen.getByRole("group", { name: `Baris transaksi ${index}` });
}

describe("phone manual transaction", () => {
  test("entry stage: two-stage nav, blank line, mode radios, add/remove lines, Lanjut -> payment", async () => {
    await ready();
    const nav = screen.getByRole("navigation", { name: "Tahap transaksi" });
    expect(within(nav).getAllByRole("button").map((button) => button.textContent?.trim())).toEqual([
      "1Entri",
      "2Pembayaran",
    ]);
    expect(nav.className).toContain("grid-cols-2");
    expect(nav.className).toContain("border-b");
    expect(nav.className).toContain("border-border");
    expect(stageButton("Entri").getAttribute("aria-current")).toBe("step");
    expect(stageButton("Entri").className).toContain("border-foreground");
    expect(activeStage()).toBe(stageButton("Entri"));
    expect(screen.queryByText("Belum ada baris")).toBeNull();
    expect(screen.queryByLabelText("Nama transaksi")).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();

    const masuk = screen.getByRole("radio", { name: "Masuk" });
    const keluar = screen.getByRole("radio", { name: "Keluar" });
    expect(masuk.getAttribute("aria-checked")).toBe("true");
    expect(keluar.getAttribute("aria-checked")).toBe("false");
    const modeGroup = screen.getByRole("radiogroup", { name: "Jenis transaksi" });
    expect(modeGroup.className).toContain("divide-border");
    expect(modeGroup.className).not.toContain("rounded-xl");

    const lanjut = screen.getByRole("button", { name: "Lanjut" }) as HTMLButtonElement;
    expect(lanjut.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(
      "Tambah minimal satu baris untuk transaksi.",
    );

    fireEvent.click(screen.getByRole("button", { name: /Tambah baris/ }));
    await waitFor(() => expect(screen.getByRole("group", { name: "Baris transaksi 2" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Hapus baris 2" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Baris transaksi 2" })).toBeNull());
    expect(entryGroup(1)).toBeTruthy();

    const only = entryGroup(1);
    const name = within(only).getByLabelText("Nama");
    fireEvent.change(name, { target: { value: "Listrik Toko" } });
    fireEvent.blur(name);
    await waitFor(() => expect(screen.getByText("1 baris")).toBeTruthy());
    expect(lanjut.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("Total masih Rp0.");

    fireEvent.change(within(only).getByLabelText("Nilai"), { target: { value: "250000" } });
    await waitFor(() => expect(lanjut.disabled).toBe(false));
    fireEvent.click(within(only).getByRole("button", { name: "Hapus baris 1" }));
    await waitFor(() => expect(within(entryGroup(1)).getByLabelText("Nama")).toHaveProperty("value", ""));
    expect(within(entryGroup(1)).getByLabelText("Nilai")).toHaveProperty("value", "");

    fireEvent.change(within(entryGroup(1)).getByLabelText("Nama"), {
      target: { value: "Listrik Toko" },
    });
    fireEvent.blur(within(entryGroup(1)).getByLabelText("Nama"));
    await waitFor(() => expect(screen.getByText("1 baris")).toBeTruthy());
    fireEvent.change(within(entryGroup(1)).getByLabelText("Nilai"), {
      target: { value: "250000" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Keluar" }));
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Keluar" }).getAttribute("aria-checked")).toBe(
        "true",
      ),
    );
    await waitFor(() => expect(lanjut.disabled).toBe(false));
    fireEvent.click(lanjut);

    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
    expect(stageButton("Pembayaran").getAttribute("aria-current")).toBe("step");
    expect(stageButton("Pembayaran").className).toContain("border-foreground");
    expect(screen.queryByRole("button", { name: "Lanjut" })).toBeNull();
    expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sebelumnya" })).toBeTruthy();
    expect(screen.getByLabelText("Ringkasan transaksi").textContent).toContain(
      "Kasir Raisya · Keluar · 1 baris",
    );
    expect(screen.getAllByText("Rp250.000").length).toBeGreaterThan(0);
    const payment = screen.getByRole("region", { name: "Pembayaran" });
    expect(payment.className).toContain("border-t-2");
    expect(payment.className).toContain("border-foreground");
    expect(screen.getByLabelText("Metode")).toBeTruthy();
    expect(screen.getByLabelText("Sumber dana")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Catatan" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Catatan" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Catatan" })).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /1 Entri/ }).getAttribute("aria-current")).toBe(
        "step",
      ),
    );
  }, 30_000);

  test("direct Pembayaran keeps Simpan disabled with the blank-line reason", async () => {
    await ready();
    fireEvent.click(stageButton("Pembayaran"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
    const simpan = screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
    expect(simpan.disabled).toBe(true);
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "Tambah minimal satu baris untuk transaksi.",
      ),
    );
  });

  test("stage resets to Entri when a new tab is created", async () => {
    await ready();
    const line = entryGroup(1);
    const name = within(line).getByLabelText("Nama");
    fireEvent.change(name, { target: { value: "Air Toko" } });
    fireEvent.blur(name);
    await waitFor(() => expect(screen.getByText("1 baris")).toBeTruthy());
    fireEvent.change(within(line).getByLabelText("Nilai"), { target: { value: "80000" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Lanjut" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /Tab transaksi \(/ }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tab transaksi" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Tab baru" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Tab transaksi" })).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /1 Entri/ }).getAttribute("aria-current")).toBe(
        "step",
      ),
    );
    expect(screen.getByRole("group", { name: "Baris transaksi 1" })).toBeTruthy();
  });

  test("Simpan submits the transaction and opens the complete sheet", async () => {
    await ready();
    const line = entryGroup(1);
    const name = within(line).getByLabelText("Nama");
    fireEvent.change(name, { target: { value: "Air Toko" } });
    fireEvent.blur(name);
    await waitFor(() => expect(screen.getByText("1 baris")).toBeTruthy());
    fireEvent.change(within(line).getByLabelText("Nilai"), { target: { value: "25000" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Lanjut" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Pembayaran" })).toBeTruthy());
    const simpan = screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
    await waitFor(() => expect(simpan.disabled).toBe(false));
    fireEvent.click(simpan);
    await waitFor(() => expect(screen.getByText("Transaksi tersimpan")).toBeTruthy());
    expect(screen.getAllByText("Rp25.000").length).toBeGreaterThan(0);
    const detail = screen.getByRole("link", { name: "Lihat detail" });
    expect(detail.getAttribute("href")).toMatch(/^\/records\/.+/);
  });
});
