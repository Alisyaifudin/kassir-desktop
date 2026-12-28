import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ActivityRow } from "~/services/activity";
import type { ActivityTableResult } from "./use-activity-table";
import { ActivityTable } from "./z-ActivityTable";

function row(overrides: Partial<ActivityRow> = {}): ActivityRow {
  return {
    id: "a1",
    at: 1_700_000_000_000,
    actorId: "c1",
    actorName: "Budi",
    actorRole: "admin",
    action: "category.update",
    entity: "category",
    entityId: "cat-1",
    entityLabel: "Minuman",
    outcome: "ok",
    detail: { changes: { name: { from: "Minuman", to: "Minuman Dingin" } } },
    deviceId: "dev-1",
    source: "ui",
    ...overrides,
  };
}

function feed(rows: ActivityRow[], total = rows.length): ActivityTableResult {
  return { rows, total, initialLoading: false, refetching: false, error: null, retry: () => {} };
}

function renderTable(options: {
  rows: ActivityRow[];
  total?: number;
  pageIndex?: number;
  pageSize?: number;
  onPageIndexChange?: (index: number) => void;
}) {
  const onPageIndexChange = options.onPageIndexChange ?? (() => {});
  const view = render(
    <ActivityTable
      feed={feed(options.rows, options.total)}
      now={1_700_000_000_000}
      filtered={false}
      pageIndex={options.pageIndex ?? 0}
      pageSize={options.pageSize ?? 50}
      onPageIndexChange={onPageIndexChange}
      onPageSizeChange={() => {}}
    />,
  );
  return { ...view, onPageIndexChange };
}

describe("ActivityTable", () => {
  test("renders one row per statement with columns, and expands to the diff", () => {
    renderTable({ rows: [row()] });

    expect(screen.getByText("Waktu")).toBeTruthy();
    expect(screen.getByText("Pelaku")).toBeTruthy();
    expect(screen.getByText("Aktivitas")).toBeTruthy();
    expect(screen.getByText("Entitas")).toBeTruthy();
    expect(screen.getByText("Budi")).toBeTruthy();
    expect(screen.getByText("mengubah kategori Minuman")).toBeTruthy();
    expect(screen.getByText("Minuman")).toBeTruthy();

    expect(screen.queryByText("Sebelum")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Buka detail aktivitas" }));
    expect(screen.getByText("Sebelum")).toBeTruthy();
    expect(screen.getByText("Sesudah")).toBeTruthy();
    expect(screen.getByText("Minuman Dingin")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tutup detail aktivitas" }));
    expect(screen.queryByText("Sebelum")).toBeNull();
  });

  test("a coalesced burst is one row that expands to every granular row", () => {
    const first = row({ id: "a1", at: 1_700_000_000_000 });
    const second = row({
      id: "a2",
      at: 1_699_999_999_000,
      detail: { changes: { name: { from: "Minuman Dingin", to: "Minuman" } } },
    });
    renderTable({ rows: [first, second] });

    expect(screen.getAllByText(/mengubah kategori/)).toHaveLength(1);
    expect(screen.getByText("2 perubahan")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Buka detail aktivitas" }));
    // Both granular statements are listed in the expanded panel.
    expect(screen.getAllByText(/mengubah kategori/)).toHaveLength(3);
  });

  test("renders page navigation and requests the next page", () => {
    const requested: number[] = [];
    renderTable({
      rows: [row()],
      total: 120,
      pageSize: 50,
      onPageIndexChange: (index) => requested.push(index),
    });

    expect(screen.getByText(/Halaman 1 \/ 3/)).toBeTruthy();
    expect(screen.getByText(/1–50 dari 120/)).toBeTruthy();
    const prev = screen.getByRole("button", { name: /Sebelumnya/ }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: /Berikutnya/ }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    fireEvent.click(next);
    expect(requested).toEqual([1]);
  });

  test("disables next on the last page", () => {
    renderTable({ rows: [row()], total: 120, pageSize: 50, pageIndex: 2 });
    expect(screen.getByText(/Halaman 3 \/ 3/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Berikutnya/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Sebelumnya/ }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
