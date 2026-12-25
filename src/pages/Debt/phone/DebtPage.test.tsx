import { beforeEach, describe, expect, test } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { PhoneDebtPage } from "./DebtPage";

beforeEach(async () => {
  await freshTill();
});

async function credit(input: {
  customerName?: string;
  note?: string;
  amount: number;
}) {
  const svc = tillService();
  const id = await Effect.runPromise(svc.transaction.add.new("incoming"));
  await Effect.runPromise(
    svc.transaction.listings.set(id, [
      {
        id: "l1",
        listingId: null,
        name: "Kopi",
        code: "",
        unit: 1,
        price: input.amount,
        qty: 1,
        discounts: [],
      },
    ]),
  );
  if (input.customerName !== undefined) {
    await Effect.runPromise(svc.transaction.set.customerName(id, input.customerName));
  }
  if (input.note !== undefined) {
    await Effect.runPromise(svc.transaction.set.note(id, input.note));
  }
  await Effect.runPromise(
    svc.transaction.methods.set(id, [{ id: "m1", methodId: "1000", value: 0 }]),
  );
  await Effect.runPromise(svc.transaction.submit(id, { cashier: "Raisya", credit: true }));
}

function renderDebt() {
  return render(
    <MemoryRouter initialEntries={["/debt"]}>
      <PhoneDebtPage />
    </MemoryRouter>,
  );
}

describe("phone debt identity", () => {
  test("shows customer name as primary and note plus date as secondary", async () => {
    await credit({ customerName: "Siti Rahma", note: "Utang warung", amount: 46_000 });
    await credit({ customerName: "", note: "", amount: 75_000 });
    renderDebt();

    const siti = await screen.findByText("Siti Rahma");
    expect(siti.className).toContain("font-semibold");
    const sitiLink = siti.closest("a")!;
    expect(sitiLink.getAttribute("aria-label")).toBe("Buka catatan Siti Rahma Rp46.000");
    expect(sitiLink.textContent).toMatch(/Utang warung · \d{1,2} [A-Za-z]+ \d{4}/);

    await waitFor(() => expect(screen.getByText("Tanpa pelanggan")).toBeTruthy());
    const anonLink = screen
      .getAllByRole("link")
      .find((link) => link.getAttribute("aria-label")?.includes("Tanpa pelanggan"))!;
    expect(anonLink.getAttribute("aria-label")).toBe("Buka catatan Tanpa pelanggan Rp75.000");
    expect(anonLink.textContent).toMatch(/Belum dibayar · \d{1,2} [A-Za-z]+ \d{4}/);
  });
});
