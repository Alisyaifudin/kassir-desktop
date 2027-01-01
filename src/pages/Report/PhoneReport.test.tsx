import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { hourOf } from "~/lib/date";
import { rangeOf } from "~/services/report/period";
import PhoneReportPage from "./PhonePage";
import PhoneClassificationPage from "./Classification/PhonePage";
import { PhoneTopbar } from "~/phone/ui/PhoneTopbar";

const seen: string[] = [];

function Probe() {
  const loc = useLocation();
  seen.push(`${loc.pathname}${loc.search}`);
  return null;
}

async function seedRecord() {
  const svc = tillService();
  const id = await Effect.runPromise(svc.transaction.add.new("incoming"));
  await Effect.runPromise(
    svc.transaction.listings.set(id, [
      {
        id: "l1",
        listingId: null,
        name: "Kopi",
        code: "K",
        unit: 1,
        price: 10_000,
        qty: 1,
        discounts: [],
      },
    ]),
  );
  await Effect.runPromise(
    svc.transaction.methods.set(id, [{ id: "m1", methodId: "1000", value: 10_000 }]),
  );
  await Effect.runPromise(svc.transaction.submit(id, { cashier: "Raisya" }));
}

beforeEach(async () => {
  seen.length = 0;
  await freshTill();
  await seedRecord();
});

describe("the report screen is a report, not a classifier", () => {
  test("it offers Sankey and Dokumen faces, and no auto-classify or record list", async () => {
    render(
      <MemoryRouter initialEntries={["/report?period=week"]}>
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Alur kategori" });
    expect(screen.getByRole("button", { name: "Sankey" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Dokumen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Klasifikasi otomatis" })).toBeNull();
    expect(screen.queryByText("Rekaman hari ini")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Buka klasifikasi/ }).length).toBeGreaterThan(0);
  });

  test("period tabs are visible, keep Minggu active, and switch period", async () => {
    render(
      <MemoryRouter initialEntries={["/report?period=week"]}>
        <Probe />
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Alur kategori" });
    const tabs = ["Hari", "Minggu", "Bulan", "Kuartal", "Tahun"].map((name) => {
      const buttons = screen.getAllByRole("button", { name });
      return buttons[0]!;
    });
    expect(tabs[1]!.getAttribute("aria-pressed")).toBe("true");
    expect(tabs[0]!.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(tabs[2]!);
    await waitFor(() => expect(tabs[2]!.getAttribute("aria-pressed")).toBe("true"));
    expect(seen.some((url) => url.includes("period=month"))).toBe(true);
    fireEvent.click(tabs[1]!);
    await waitFor(() => expect(tabs[1]!.getAttribute("aria-pressed")).toBe("true"));
    expect(seen.some((url) => url.includes("period=week"))).toBe(true);
  });
});

describe("the Sankey expansion", () => {
  test("clicking Masuk opens the hourly distribution and a bar opens classification for that hour", async () => {
    await Effect.runPromise(
      tillService().report.set.startDay(
        rangeOf("day", Date.now()).start,
        rangeOf("day", Date.now()).end,
      ),
    );

    render(
      <MemoryRouter initialEntries={["/report"]}>
        <Probe />
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
          <Route path="/report/classification" element={<PhoneClassificationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Alur kategori" });
    const incoming = await screen.findByRole("button", { name: /^Masuk Rp/ });
    fireEvent.click(incoming);

    await screen.findByRole("heading", { name: /Distribusi Masuk/ });
    const hour = hourOf(Date.now());
    const hourLabel = `jam ${hour.toString().padStart(2, "0")}:00`;
    const bars = screen.getAllByRole("button", { name: /Buka klasifikasi/ });
    const bar = bars.find((candidate) => candidate.getAttribute("aria-label")?.includes(hourLabel));
    expect(bar).toBeTruthy();
    fireEvent.click(bar!);

    await screen.findByText("Rekaman hari ini");
    expect(seen.some((url) => url.includes("/report/classification?"))).toBe(true);
    expect(seen.some((url) => url.includes(`hour=${hour}`))).toBe(true);
    expect(screen.getByText(/Filter jam/)).toBeTruthy();
  });
});

describe("the classification screen", () => {
  test("owns Klasifikasi otomatis and clears the day's unclassified lines", async () => {
    render(
      <MemoryRouter initialEntries={["/report/classification"]}>
        <Routes>
          <Route path="/report/classification" element={<PhoneClassificationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const button = await screen.findByRole("button", { name: "Klasifikasi otomatis" });
    expect(await screen.findByText(/baris belum jelas/)).toBeTruthy();
    fireEvent.click(button);

    await waitFor(() => expect(screen.getByText("Semua baris sudah jelas")).toBeTruthy());
  });

  test("opens a record and returns to the day's list", async () => {
    render(
      <MemoryRouter initialEntries={["/report/classification"]}>
        <PhoneTopbar />
        <Probe />
        <Routes>
          <Route path="/report/classification" element={<PhoneClassificationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Rekaman hari ini");
    const recordButton = [...document.querySelectorAll("button")].find(
      (candidate) =>
        candidate.textContent?.includes("Rp10.000") &&
        candidate.textContent?.includes("Raisya"),
    ) as HTMLButtonElement;
    expect(recordButton).toBeTruthy();
    fireEvent.click(recordButton);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Kategori item" })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await screen.findByText("Rekaman hari ini");
  });
});
