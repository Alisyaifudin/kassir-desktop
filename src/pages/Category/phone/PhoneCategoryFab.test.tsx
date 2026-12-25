import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { freshTill } from "~/integration/till-harness";
import { PhoneCategoriesPage } from "./PhonePage";

beforeEach(async () => {
  await freshTill();
});

describe("phone category FAB", () => {
  test("replaces the old footer button and opens the add sheet", async () => {
    render(
      <MemoryRouter>
        <PhoneCategoriesPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Belum ada kategori")).toBeTruthy();
    expect(screen.queryByText("Tambah Kategori")).toBeNull();
    const fab = screen.getByRole("button", { name: "Tambah Kategori" });
    expect(fab.className).toContain("rounded-full");
    expect(fab.className).toContain("size-14");
    expect(fab.className).toContain("absolute");
    expect(document.querySelector(".border-t.bg-background.px-4.py-3")).toBeNull();
    expect(document.querySelector(".overflow-y-auto")?.className).toContain("pb-20");
    fireEvent.click(fab);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tambah Kategori" })).toBeTruthy());
    const submit = screen.getByRole("button", { name: "Tambah" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("mis. Minuman"), {
      target: { value: "Minuman" },
    });
    await waitFor(() => expect(submit.disabled).toBe(false));
  });
});
