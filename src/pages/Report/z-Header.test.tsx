import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Effect } from "effect";
import { MemoryRouter } from "react-router";
import type { DayProgress, PeriodDay, ReportCategory, ReportDay, ReportTotals } from "~/services/report";
import type { Info } from "~/services/info";
import { pageData } from "./data";
import { Header } from "./z-Header";

const EMPTY_INFO: Info = {
  name: "Toko",
  owner: "Toko",
  address: "",
  footer: "",
  header: "",
  showCashier: true,
};

const EMPTY_TOTALS: ReportTotals = {
  incoming: 0,
  outcoming: 0,
  rounding: 0,
  categories: [],
  lines: 0,
  unclassified: 0,
  stale: 0,
  excluded: [],
  discounts: [],
};

const EMPTY_DAY: ReportDay = { started: true, records: [] };

let seq = 0;

function renderHeader(progress: DayProgress) {
  const key = ++seq;
  return render(
    <MemoryRouter initialEntries={["/report"]}>
      <pageData.Provider
        deps={[`z-header-${key}`]}
        sources={{
          day: Effect.succeed(EMPTY_DAY),
          progress: Effect.succeed(progress),
          categories: Effect.succeed([] as ReportCategory[]),
          report: Effect.succeed({
            kind: "day" as const,
            range: { start: 0, end: 1 },
            totals: EMPTY_TOTALS,
            days: [] as PeriodDay[],
            started: true,
            info: EMPTY_INFO,
          }),
        }}
      >
        <Header />
      </pageData.Provider>
    </MemoryRouter>,
  );
}

describe("the day counter", () => {
  test("offers Klasifikasi otomatis in the header", async () => {
    renderHeader({ records: 1, lines: 5, unclassified: 3, stale: 0 });

    await screen.findByRole("button", { name: "Klasifikasi otomatis" });
  });

  test("says everything is clear only when nothing is unclassified or stale", async () => {
    renderHeader({ records: 1, lines: 5, unclassified: 0, stale: 0 });

    await screen.findByText("Semua baris sudah jelas");
  });

  test("does not claim all clear while a record has gone stale", async () => {
    // The report view warns about these lines, so the header has to say the same
    // thing rather than reporting the day as done.
    renderHeader({ records: 1, lines: 5, unclassified: 0, stale: 3 });

    await screen.findByText((_, element) =>
      element?.tagName === "P" && /3 baris berubah setelah diklasifikasi/.test(element.textContent ?? ""),
    );
    expect(screen.queryByText("Semua baris sudah jelas")).toBeNull();
  });

  test("prioritises unclassified lines, then stale ones", async () => {
    renderHeader({ records: 1, lines: 5, unclassified: 2, stale: 3 });

    await screen.findByText((_, element) =>
      element?.tagName === "P" && /2 dari 5 baris belum jelas/.test(element.textContent ?? ""),
    );
    expect(screen.queryByText(/berubah setelah diklasifikasi/)).toBeNull();
  });
});
