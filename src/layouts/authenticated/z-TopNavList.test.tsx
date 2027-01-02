import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Effect, Stream } from "effect";
import { MemoryRouter } from "react-router";
import { offerServiceStub } from "~/integration/service-proxy";
import { ALL_PERMISSION_CODES } from "~/lib/permissions";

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

const { TopNavList } = await import("./z-TopNavList");
const { titleForPath } = await import("./z-Topbar");

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TopNavList />
    </MemoryRouter>,
  );
}

describe("topbar route titles and top nav segments", () => {
  test("/network is titled Analisis", () => {
    expect(titleForPath("/network")).toBe("Analisis");
    expect(titleForPath("/")).toBe("Beranda");
  });

  test("/analytics/products does not activate Produk", () => {
    renderAt("/analytics/products");
    const produk = screen.getByRole("link", { name: "Produk" });
    expect(produk.className).not.toContain("bg-white");
    expect(produk.className).toContain("text-primary/70");
  });

  test("/products/123 activates only the products segment", () => {
    renderAt("/products/123");
    const produk = screen.getByRole("link", { name: "Produk" });
    expect(produk.className).toContain("bg-white");
    expect(produk.className).not.toContain("text-primary/70");
  });

  test("/products-old does not activate Produk", () => {
    renderAt("/products-old");
    const produk = screen.getByRole("link", { name: "Produk" });
    expect(produk.className).not.toContain("bg-white");
  });
});
