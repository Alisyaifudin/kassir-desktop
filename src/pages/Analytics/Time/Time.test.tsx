import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { freshTill } from "~/integration/till-harness";
import type { HourStat, WeekdayStat } from "~/services/analytics";
import { Body as DesktopBody } from "./page";
import { Body as PhoneBody } from "./PhonePage";

const hours: HourStat[] = [{ hour: 22, count: 5, total: 50_000 }];
const weekdays: WeekdayStat[] = [{ weekday: 3, count: 5, total: 50_000 }];

beforeEach(async () => {
  await freshTill();
});

function expectEmptyHourWindow() {
  const labels = screen.getAllByText("Jam tersibuk");
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) {
    const card = label.parentElement!;
    expect(card.textContent).toContain("—");
    expect(card.textContent).not.toContain("0 transaksi");
    expect(card.textContent).not.toContain("08.00");
  }
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Tidak ada transaksi pada jendela jam ini").length).toBeGreaterThan(0);
  expect(screen.getAllByText(/08\.00–21\.00/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Rp0/)).toBeNull();
  expect(screen.getAllByText(/Total omzet pada jam tersibuk: —\./).length).toBeGreaterThan(0);
}

function moveWindowTo22() {
  const end = screen.getByRole("slider", { name: "Jam selesai" });
  fireEvent.keyDown(end, { key: "End" });
  const start = screen.getByRole("slider", { name: "Jam mulai" });
  for (let i = 0; i < 14; i += 1) fireEvent.keyDown(start, { key: "ArrowRight" });
}

describe("Analytics Time empty hour window", () => {
  test("desktop shows empty window state and responds to the slider", async () => {
    render(<DesktopBody hours={hours} weekdays={weekdays} />);
    await waitFor(() => expectEmptyHourWindow());
    moveWindowTo22();
    await waitFor(() => {
      expect(screen.queryByText("Tidak ada transaksi pada jendela jam ini")).toBeNull();
      expect(screen.getByText("22.00")).toBeTruthy();
      expect(screen.queryByText("—")).toBeNull();
    });
  });

  test("total zero keeps the existing empty week state on both layouts", async () => {
    const desktop = render(<DesktopBody hours={[]} weekdays={[]} />);
    expect(screen.getByText("Belum ada penjualan pada minggu ini.")).toBeTruthy();
    desktop.unmount();
    render(<PhoneBody hours={[]} weekdays={[]} onThisWeek={() => undefined} />);
    expect(screen.getByText("Belum ada penjualan")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lihat minggu ini" })).toBeTruthy();
  });

  test("phone shows empty window state and responds to the slider", async () => {
    render(<PhoneBody hours={hours} weekdays={weekdays} onThisWeek={() => undefined} />);
    await waitFor(() => expectEmptyHourWindow());
    moveWindowTo22();
    await waitFor(() => {
      expect(screen.queryByText("Tidak ada transaksi pada jendela jam ini")).toBeNull();
      expect(screen.getByText("22.00")).toBeTruthy();
      expect(screen.queryByText("—")).toBeNull();
    });
  });
});
