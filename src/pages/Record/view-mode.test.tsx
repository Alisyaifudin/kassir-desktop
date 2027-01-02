import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { rangeOf } from "~/services/report/period";
import Page from "./page";

let url = "";
function Probe() {
  const loc = useLocation();
  url = `${loc.pathname}${loc.search}`;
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
  url = "";
  await freshTill();
  await seedRecord();
  const day = rangeOf("day", Date.now());
  await Effect.runPromise(tillService().report.set.startDay(day.start, day.end));
});

describe("records view toggle", () => {
  test("toggles the right pane between detail and classification while keeping the list", async () => {
    render(
      <MemoryRouter initialEntries={["/records"]}>
        <Probe />
        <Routes>
          <Route path="/records" element={<Page />} />
        </Routes>
      </MemoryRouter>,
    );

    const row = await waitFor(() => {
      const found = document.querySelector("[data-record]");
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    fireEvent.click(row);
    await waitFor(() => expect(url).toContain("selected="));

    fireEvent.click(screen.getByRole("button", { name: "Klasifikasi" }));
    await waitFor(() =>
      expect(screen.getByRole("columnheader", { name: "Kategori" })).toBeTruthy(),
    );
    expect(document.querySelectorAll("[data-record]").length).toBeGreaterThan(0);
    expect(url).toContain("view=classify");
    expect(url).toContain("selected=");

    fireEvent.click(screen.getByRole("button", { name: "Lihat" }));
    await waitFor(() => expect(url).not.toContain("view=classify"));
    expect(document.querySelectorAll("[data-record]").length).toBeGreaterThan(0);
  });
});
