import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { Effect } from "effect";
import { freshTill, tillService } from "~/integration/till-harness";
import { PhoneExtrasPage } from "./PhonePage";
import { PhoneExtraDetailPage } from "./PhoneDetailPage";

let storage: Awaited<ReturnType<typeof freshTill>>["storage"];

beforeEach(async () => {
  ({ storage } = await freshTill());
});

function renderExtras() {
  return render(
    <MemoryRouter initialEntries={["/extras"]}>
      <Routes>
        <Route path="/extras" element={<PhoneExtrasPage />} />
        <Route path="/extras/new" element={<div>Biaya baru</div>} />
        <Route path="/extras/:id" element={<div>Edit biaya</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("phone extra list", () => {
  test("admin gets a circular FAB and the old empty create action is gone", async () => {
    renderExtras();
    expect(await screen.findByText("Belum ada biaya lainnya")).toBeTruthy();
    expect(screen.queryByText("Tambah biaya lainnya")).toBeNull();
    const fab = screen.getByRole("link", { name: "Tambah biaya lainnya" });
    expect(fab.getAttribute("href")).toBe("/extras/new");
    expect(fab.getAttribute("title")).toBe("Tambah biaya lainnya");
    expect(fab.className).toContain("size-14");
    expect(fab.className).toContain("rounded-full");
    expect(fab.className).toContain("absolute");
    expect(fab.className).toContain("right-3");
    expect(fab.className).toContain("bottom-3");
    expect(screen.getAllByRole("link", { name: "Tambah biaya lainnya" })).toHaveLength(1);
    expect(document.querySelector(".border-t.bg-background.px-4.py-3")).toBeNull();
    const scroll = document.querySelector(".overflow-y-auto");
    expect(scroll?.className).toContain("pb-20");

    fireEvent.click(fab);
    await waitFor(() => expect(screen.getByText("Biaya baru")).toBeTruthy());
  });

  test("card body is selectable and only the borderless pencil link navigates", async () => {
    await Effect.runPromise(
      tillService().extra.add({ name: "Ongkir", kind: "number", value: 2_000, flag: 0 }),
    );
    renderExtras();
    const name = await screen.findByText("Ongkir");
    expect(name.closest("a")).toBeNull();
    const list = screen.getByRole("list", { name: "Daftar biaya lainnya" });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("aria-label")).toBe("Ubah Ongkir");
    expect(links[0]!.getAttribute("title")).toBe("Ubah");
    expect(links[0]!.className).not.toContain("border");
    fireEvent.click(name);
    expect(screen.queryByText("Edit biaya")).toBeNull();
    fireEvent.click(links[0]!);
    await waitFor(() => expect(screen.getByText("Edit biaya")).toBeTruthy());
  });

  test("search clear X is the only reset; no duplicate Reset/Reset pencarian buttons", async () => {
    await Effect.runPromise(
      tillService().extra.add({ name: "Ongkir", kind: "number", value: 2_000, flag: 0 }),
    );
    renderExtras();
    await screen.findByText("Ongkir");
    const search = screen.getByRole("searchbox", { name: "Cari biaya" });
    fireEvent.change(search, { target: { value: "zz" } });
    expect(await screen.findByText("Tidak ada biaya yang cocok")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset pencarian" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    await screen.findByText("Ongkir");
    fireEvent.change(search, { target: { value: "Ong" } });
    await waitFor(() => expect(screen.getByText("Ongkir")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset pencarian" })).toBeNull();
  });

  test("edit form and delete sheet show one Rp prefix", async () => {
    const id = await Effect.runPromise(
      tillService().extra.add({ name: "Ongkir", kind: "number", value: 3_000, flag: 0 }),
    );
    render(
      <MemoryRouter initialEntries={[`/extras/${id}`]}>
        <PhoneExtraDetailPage id={id} />
      </MemoryRouter>,
    );
    const input = (await screen.findByDisplayValue("Rp3.000")) as HTMLInputElement;
    expect(input.value).toBe("Rp3.000");
    expect(document.body.textContent).not.toContain("Rp Rp");
    fireEvent.click(screen.getByRole("button", { name: /Hapus biaya ini/ }));
    await waitFor(() =>
      expect(screen.getByText("Angka · Rp3.000")).toBeTruthy(),
    );
    expect(document.body.textContent).not.toContain("Rp Rp");
  });

  test("non-admin does not get the FAB", async () => {
    storage.entries.set("user", { id: "c1", name: "Raisya", role: "user" });
    renderExtras();
    expect(await screen.findByText("Belum ada biaya lainnya")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Tambah biaya lainnya" })).toBeNull();
  });
});
