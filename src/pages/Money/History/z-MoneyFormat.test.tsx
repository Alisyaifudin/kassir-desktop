import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { freshTill } from "~/integration/till-harness";
import { TableList } from "./z-TableList";
import type { MoneyRow } from "./with-diff";

beforeEach(async () => {
  await freshTill();
});

function row(value: number): MoneyRow {
  return {
    id: "m1",
    pocketId: "p1",
    timestamp: 1_700_000_000_000,
    value,
    note: "Saldo awal",
    updatedAt: 1,
    syncAt: null,
    deletedAt: null,
    diff: 0,
  };
}

describe("desktop money sign formatting", () => {
  test("negative values read -Rp50.000 in the table and the delete sheet", () => {
    const { container } = render(<TableList money={[row(-50_000)]} type="absolute" />);
    expect(container.textContent).toContain("-Rp50.000");
    expect(container.textContent).not.toContain("Rp-50.000");
    fireEvent.click(screen.getByRole("button", { name: "Hapus catatan" }));
    expect(screen.getByRole("dialog").textContent).toContain("-Rp50.000");
    expect(screen.getByRole("dialog").textContent).not.toContain("Rp-50.000");
  });

  test("positive values stay Rp50.000", () => {
    const { container } = render(<TableList money={[row(50_000)]} type="absolute" />);
    expect(container.textContent).toContain("Rp50.000");
    expect(container.textContent).not.toContain("-Rp");
  });
});
