import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { formatDate, hourOf } from "~/lib/date";
import { hourRangeOf, rangeOf } from "~/services/report/period";
import PhoneReportPage from "./PhonePage";
import { PhoneRecordListPage } from "~/pages/Record/phone/RecordListPage";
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


async function waitSankeyIdle() {
  await waitFor(
    () => {
      const container = document.querySelector("[data-sankey-phase]");
      expect(container?.getAttribute("data-sankey-phase")).toBe("idle");
    },
    { timeout: 3000 },
  );
}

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

  test("the diagram has its own pan/zoom canvas toolbar and fullscreen mode", async () => {
    await Effect.runPromise(
      tillService().report.set.startDay(
        rangeOf("day", Date.now()).start,
        rangeOf("day", Date.now()).end,
      ),
    );
    render(
      <MemoryRouter initialEntries={["/report?period=week"]}>
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Alur kategori" });
    expect(screen.getByRole("button", { name: "Perbesar diagram" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Perkecil diagram" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tampilkan seluruh diagram" })).toBeTruthy();

    const fullscreen = screen.getByRole("button", {
      name: "Tampilkan diagram layar penuh",
    });
    fireEvent.click(fullscreen);
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Keluar dari layar penuh" })
          .getAttribute("aria-pressed"),
      ).toBe("true"),
    );
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Tampilkan diagram layar penuh" }),
      ).toBeTruthy(),
    );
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
  test("clicking a category node expands the diagram itself and Naik steps back out", async () => {
    await Effect.runPromise(
      tillService().report.set.startDay(
        rangeOf("day", Date.now()).start,
        rangeOf("day", Date.now()).end,
      ),
    );

    render(
      <MemoryRouter initialEntries={["/report"]}>
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
          <Route path="/records" element={<PhoneRecordListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Alur kategori" });
    const categoryNode = await screen.findByRole("button", { name: /^Jual Rp.*lihat distribusi/ });
    fireEvent.click(categoryNode);

    await screen.findByText(/Rincian Jual \(Masuk\)/);
    const hour = hourOf(Date.now());
    const hourStart = `${hour.toString().padStart(2, "0")}:00`;
    const hourButton = await screen.findByRole("button", {
      name: new RegExp(`^${hourStart}`),
    });

    // Clicking the hour branch expands its lines in the next diagram column.
    fireEvent.click(hourButton);
    await screen.findByRole("button", { name: /Kopi .*buka klasifikasi/ });

    // Up from lines collapses the hour children, up again returns to the full
    // Sankey with its category nodes clickable again.
    fireEvent.click(screen.getByRole("button", { name: "Naik satu tingkat" }));
    await waitFor(() =>
      expect(
        screen.queryAllByRole("button", { name: /Kopi .*buka klasifikasi/ }).length,
      ).toBe(0),
    );
    await waitSankeyIdle();
    fireEvent.click(screen.getByRole("button", { name: "Naik satu tingkat" }));
    await waitSankeyIdle();
    await screen.findByRole("button", { name: /^Jual Rp.*lihat distribusi/ });
    expect(screen.queryAllByRole("button", { name: "Naik satu tingkat" }).length).toBe(0);

    // Clicking the left root of the drill diagram also goes up the tree.
    fireEvent.click(await screen.findByRole("button", { name: /^Jual Rp.*lihat distribusi/ }));
    await screen.findByText(/Rincian Jual \(Masuk\)/);
    await screen.findByRole("button", { name: /^Jual Rp.*naik satu tingkat/ });
    fireEvent.click(screen.getByRole("button", { name: /^Jual Rp.*naik satu tingkat/ }));
    await waitSankeyIdle();
    await screen.findByRole("button", { name: /^Jual Rp.*lihat distribusi/ });
  }, 10_000);

  test("hour branch -> line -> classification with the record selected", async () => {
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
          <Route path="/records" element={<PhoneRecordListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Alur kategori" });
    const category = await screen.findByRole("button", { name: /^Jual Rp.*lihat distribusi/ });
    fireEvent.click(category);

    await screen.findByText(/Rincian Jual \(Masuk\)/);
    const hour = hourOf(Date.now());
    const hourStart = `${hour.toString().padStart(2, "0")}:00`;
    const hourButton = await screen.findByRole("button", {
      name: new RegExp(`^${hourStart}`),
    });
    fireEvent.click(hourButton);

    const lineButton = await screen.findByRole("button", {
      name: /Kopi .*buka klasifikasi/,
    });
    fireEvent.click(lineButton);

    await screen.findByRole("heading", { name: "Kategori item" });
    expect(seen.some((url) => url.includes("/records?") && url.includes("view=classify"))).toBe(true);
    expect(seen.some((url) => url.includes(`hour=${hour}`))).toBe(true);
    expect(seen.some((url) => url.includes("selected="))).toBe(true);
  });

  test("a week report expands day branches into hours in the same diagram", async () => {
    await Effect.runPromise(
      tillService().report.set.startDay(
        rangeOf("day", Date.now()).start,
        rangeOf("day", Date.now()).end,
      ),
    );

    render(
      <MemoryRouter initialEntries={["/report?period=week"]}>
        <Probe />
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
          <Route path="/records" element={<PhoneRecordListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: "Alur kategori" });
    const categoryNode = await screen.findByRole("button", { name: /^Jual Rp.*lihat distribusi/ });
    fireEvent.click(categoryNode);
    await screen.findByText(/Rincian Jual \(Masuk\)/);

    const today = formatDate(rangeOf("day", Date.now()).start, "long");
    const dayButton = await screen.findByRole("button", {
      name: new RegExp(`^${today} Rp`),
    });
    fireEvent.click(dayButton);

    const hour = hourOf(Date.now());
    const hourStart = `${hour.toString().padStart(2, "0")}:00`;
    const hourButton = await screen.findByRole("button", {
      name: new RegExp(`^${hourStart}`),
    });
    fireEvent.click(hourButton);
    const lineButton = await screen.findByRole("button", {
      name: /Kopi .*buka klasifikasi/,
    });
    fireEvent.click(lineButton);
    await screen.findByRole("heading", { name: "Kategori item" });
  });
});

describe("the drill depth in the URL", () => {
  test("a refreshed report restores the focused hour from query params", async () => {
    await Effect.runPromise(
      tillService().report.set.startDay(
        rangeOf("day", Date.now()).start,
        rangeOf("day", Date.now()).end,
      ),
    );
    const params = new URLSearchParams({
      dive: "category:incoming:C:jual",
      drillHour: hourRangeOf(Date.now()).start.toString(),
    });

    render(
      <MemoryRouter initialEntries={[`/report?${params.toString()}`]}>
        <Routes>
          <Route path="/report" element={<PhoneReportPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText(/Rincian Jual \(Masuk\)/);
    // It restored straight to the focused hour: its lines are on screen without
    // clicking the category or the hour branch again.
    await screen.findByRole("button", { name: /Kopi .*buka klasifikasi/ });
  });
});

describe("the classification screen", () => {
  test("owns Klasifikasi otomatis and clears the day's unclassified lines", async () => {
    render(
      <MemoryRouter initialEntries={["/records?view=classify"]}>
        <Routes>
          <Route path="/records" element={<PhoneRecordListPage />} />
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
      <MemoryRouter initialEntries={["/records?view=classify"]}>
        <PhoneTopbar />
        <Probe />
        <Routes>
          <Route path="/records" element={<PhoneRecordListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const recordButton = await waitFor(() => {
      const found = [...document.querySelectorAll("button")].find(
        (candidate) =>
          candidate.textContent?.includes("Rp10.000") &&
          candidate.textContent?.includes("Raisya"),
      ) as HTMLButtonElement | undefined;
      expect(found).toBeTruthy();
      return found!;
    });
    fireEvent.click(recordButton);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Kategori item" })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() =>
      expect(document.querySelectorAll("[data-record]").length).toBeGreaterThan(0),
    );
  });
});
