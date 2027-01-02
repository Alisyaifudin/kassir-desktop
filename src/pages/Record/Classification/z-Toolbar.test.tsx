import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Effect } from "effect";
import { MemoryRouter } from "react-router";
import type { DayProgress, ReportCategory, ReportDay } from "~/services/report";
import { pageData } from "./data";
import { ClassifyToolbar } from "./z-Toolbar";

const EMPTY_DAY: ReportDay = { started: true, records: [] };

let seq = 0;

function renderToolbar(progress: DayProgress) {
  const key = ++seq;
  return render(
    <MemoryRouter initialEntries={["/records?view=classify"]}>
      <pageData.Provider
        deps={[`z-toolbar-${key}`]}
        sources={{
          day: Effect.succeed(EMPTY_DAY),
          progress: Effect.succeed(progress),
          categories: Effect.succeed([] as ReportCategory[]),
        }}
      >
        <ClassifyToolbar time={Date.now()} />
      </pageData.Provider>
    </MemoryRouter>,
  );
}

describe("classification toolbar", () => {
  test("offers Klasifikasi otomatis and the categories link", async () => {
    renderToolbar({ records: 1, lines: 5, unclassified: 3, stale: 0 });

    await screen.findByRole("button", { name: "Klasifikasi otomatis" });
    expect(screen.getByRole("link", { name: "Kategori" })).toBeTruthy();
  });

  test("says everything is clear only when nothing is unclassified or stale", async () => {
    renderToolbar({ records: 1, lines: 5, unclassified: 0, stale: 0 });
    await screen.findByText("Semua baris sudah jelas");
  });

  test("does not claim all clear while a record has gone stale", async () => {
    renderToolbar({ records: 1, lines: 5, unclassified: 0, stale: 3 });
    await screen.findByText((_, element) =>
      element?.tagName === "P" &&
      /3 baris berubah setelah diklasifikasi/.test(element.textContent ?? ""),
    );
    expect(screen.queryByText("Semua baris sudah jelas")).toBeNull();
  });

  test("prioritises unclassified lines, then stale ones", async () => {
    renderToolbar({ records: 1, lines: 5, unclassified: 2, stale: 3 });
    await screen.findByText((_, element) =>
      element?.tagName === "P" && /2 dari 5 baris belum jelas/.test(element.textContent ?? ""),
    );
    expect(screen.queryByText(/berubah setelah diklasifikasi/)).toBeNull();
  });
});
