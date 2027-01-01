import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Effect } from "effect";
import { MemoryRouter } from "react-router";
import type { DayProgress, ReportCategory, ReportDay } from "~/services/report";
import { pageData } from "./data";
import { Header } from "./z-Header";

const EMPTY_DAY: ReportDay = { started: true, records: [] };

let seq = 0;

function renderHeader(progress: DayProgress) {
  const key = ++seq;
  return render(
    <MemoryRouter initialEntries={["/report/classification"]}>
      <pageData.Provider
        deps={[`z-header-${key}`]}
        sources={{
          day: Effect.succeed(EMPTY_DAY),
          progress: Effect.succeed(progress),
          categories: Effect.succeed([] as ReportCategory[]),
        }}
      >
        <Header time={Date.now()} />
      </pageData.Provider>
    </MemoryRouter>,
  );
}

describe("the day counter", () => {
  test("offers Klasifikasi otomatis in the classification header", async () => {
    renderHeader({ records: 1, lines: 5, unclassified: 3, stale: 0 });

    await screen.findByRole("button", { name: "Klasifikasi otomatis" });
  });

  test("says everything is clear only when nothing is unclassified or stale", async () => {
    renderHeader({ records: 1, lines: 5, unclassified: 0, stale: 0 });

    await screen.findByText("Semua baris sudah jelas");
  });

  test("does not claim all clear while a record has gone stale", async () => {
    renderHeader({ records: 1, lines: 5, unclassified: 0, stale: 3 });

    await screen.findByText((_, element) =>
      element?.tagName === "P" &&
      /3 baris berubah setelah diklasifikasi/.test(element.textContent ?? ""),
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
