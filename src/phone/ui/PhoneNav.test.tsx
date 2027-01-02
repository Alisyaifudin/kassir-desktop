import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router";
import { Effect, Stream } from "effect";
import { ALL_PERMISSION_CODES } from "~/lib/permissions";
import { offerServiceStub } from "~/integration/service-proxy";
import { route } from "~/services/route/instance";
import { RouteSync } from "~/services/route/react";
import { PhoneDock } from "./PhoneDock";
import { PhoneTopbar } from "./PhoneTopbar";

const user = {
  id: "c1",
  name: "Raisya",
  policyId: "pol_admin",
  policyName: "Admin",
  permissions: [...ALL_PERMISSION_CODES],
};
offerServiceStub({
  service: {
    auth: {
      get: () => Effect.succeed(user),
      changes: Stream.make(user),
    },
  },
});

function Shell() {
  return (
    <>
      <PhoneTopbar />
      <PhoneDock />
    </>
  );
}

const urls = () => Effect.runSync(route.get()).map((entry) => entry.url);

function renderAt(entry: string) {
  Effect.runSync(route.reset(entry));
  const router = createMemoryRouter(
    [
      {
        path: "/",
        Component: RouteSync,
        children: [
          { index: true, Component: Shell },
          { path: "*", Component: Shell },
        ],
      },
    ],
    { initialEntries: [entry] },
  );
  const view = render(<RouterProvider router={router} />);
  return { router, view };
}

afterEach(() => cleanup());

describe("phone bottom dock", () => {
  test("renders exactly Toko, Produk, Pengaturan with correct active matching", async () => {
    const cases: [string, string | null][] = [
      ["/pos", "Toko"],
      ["/pos/draft", "Toko"],
      ["/products", "Produk"],
      ["/products/new", "Produk"],
      ["/products/abc", "Produk"],
      ["/setting", "Pengaturan"],
      ["/setting/printer", "Pengaturan"],
      ["/restock", null],
      ["/", null],
    ];
    for (const [entry, active] of cases) {
      const { view } = renderAt(entry);
      await waitFor(() =>
        expect(screen.getByRole("navigation", { name: "Navigasi utama" })).toBeTruthy(),
      );
      const nav = screen.getByRole("navigation", { name: "Navigasi utama" });
      const links = within(nav).getAllByRole("link");
      expect(links.map((link) => link.textContent?.trim())).toEqual([
        "Toko",
        "Produk",
        "Pengaturan",
      ]);
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "/pos",
        "/products",
        "/setting",
      ]);
      expect(within(nav).queryByRole("link", { name: "Beranda" })).toBeNull();
      const current = links
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent?.trim());
      expect(current).toEqual(active === null ? [] : [active]);
      view.unmount();
    }
  });
});

describe("phone topbar back button", () => {
  test("shows back on every route except home", async () => {
    for (const entry of [
      "/",
      "/pos",
      "/products",
      "/products/new",
      "/products/abc",
      "/setting",
      "/setting/printer",
      "/restock",
      "/records",
      "/report",
    ]) {
      const { view } = renderAt(entry);
      await waitFor(() => expect(screen.getByRole("banner")).toBeTruthy());
      const back = screen.queryByRole("button", { name: "Kembali" });
      if (entry === "/") {
        expect(back).toBeNull();
        expect(screen.getByRole("heading", { name: "Beranda" })).toBeTruthy();
      } else {
        expect(back).toBeTruthy();
        expect(back?.getAttribute("title")).toBe("Kembali");
      }
      view.unmount();
    }
  });

  test("back falls back to home when the stack has no previous screen", async () => {
    const { router, view } = renderAt("/pos");
    await waitFor(() => expect(urls()).toEqual(["/pos"]));
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(urls()).toEqual(["/"]);
    view.unmount();
  });

  test("back pops to the previous screen in the stack", async () => {
    const { router, view } = renderAt("/");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Beranda" })).toBeTruthy());
    await waitFor(() => expect(urls()).toEqual(["/"]));
    const nav = screen.getByRole("navigation", { name: "Navigasi utama" });
    fireEvent.click(within(nav).getByRole("link", { name: "Toko" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/pos"));
    await waitFor(() => expect(urls()).toEqual(["/", "/pos"]));
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(urls()).toEqual(["/"]);
    view.unmount();
  });
});
