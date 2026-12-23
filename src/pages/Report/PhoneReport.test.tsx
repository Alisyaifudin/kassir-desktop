import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { PhoneTopbar } from "~/phone/ui/PhoneTopbar";
import PhoneReportPage from "./PhonePage";

const seen: string[] = [];

function Probe() {
  const loc = useLocation();
  seen.push(`${loc.pathname}${loc.search}`);
  return null;
}

beforeEach(async () => {
  seen.length = 0;
  await freshTill();
  const svc = tillService();
  const id = await Effect.runPromise(svc.transaction.add.new("incoming"));
  await Effect.runPromise(
    svc.transaction.listings.set(id, [
      { id: "l1", listingId: null, name: "Kopi", code: "K", unit: 1, price: 10_000, qty: 1, discounts: [] },
    ]),
  );
  await Effect.runPromise(svc.transaction.methods.set(id, [{ id: "m1", methodId: "1000", value: 10_000 }]));
  await Effect.runPromise(svc.transaction.submit(id, { cashier: "Raisya" }));
});

describe("phone report transitions", () => {
  test("day pick from a period report writes time+no view atomically and opens classifier", async () => {
    render(
      <MemoryRouter initialEntries={["/report?period=week&view=laporan"]}>
        <PhoneTopbar />
        <Probe />
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText("Pilih hari pada periode ini")).toBeTruthy());
    fireEvent.click(screen.getByText("Pilih hari pada periode ini"));
    const dayButtons = [...document.querySelectorAll("details button")];
    const dayButton =
      (dayButtons.find((button) => button.textContent?.includes("1 rekaman")) as HTMLButtonElement) ??
      (dayButtons[dayButtons.length - 1] as HTMLButtonElement);
    expect(dayButton).toBeTruthy();
    const before = seen.length;
    fireEvent.click(dayButton);

    await waitFor(() => expect(screen.getByText("Rekaman hari ini")).toBeTruthy());
    const after = seen.slice(before);
    const final = after[after.length - 1] ?? "";
    expect(final).toContain("/report?");
    expect(final).toContain("time=");
    expect(final).not.toContain("view=laporan");
    expect(final).not.toContain("selected=");
    // No intermediate render with the old report view and the new day together.
    expect(after.some((url) => url.includes("view=laporan") && url.includes("time="))).toBe(false);

    const recordButton = [...document.querySelectorAll("button")].find(
      (button) => button.textContent?.includes("Rp10.000") && button.textContent?.includes("Raisya"),
    ) as HTMLButtonElement;
    expect(recordButton).toBeTruthy();
    fireEvent.click(recordButton);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Kategori item" })).toBeTruthy());
    expect(screen.getByRole("heading", { name: "Klasifikasi" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Daftar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kembali ke daftar" })).toBeNull();
    const afterPick = seen.length;
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(screen.getByText("Rekaman hari ini")).toBeTruthy());
    expect(seen.slice(afterPick).some((url) => url.includes("selected="))).toBe(false);
    expect(screen.getByRole("heading", { name: "Laporan" })).toBeTruthy();
  });
});
