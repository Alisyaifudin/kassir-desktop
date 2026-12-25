import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { NetworkErrorState } from "./page";

describe("NetworkErrorState", () => {
  test("shows friendly copy, retries, and keeps technical detail collapsed", () => {
    let retried = 0;
    const { container } = render(
      <NetworkErrorState message="[e2e] unmocked product_graph" onRetry={() => (retried += 1)} />,
    );
    expect(screen.getByRole("heading", { name: "Gagal memuat jaringan" })).toBeTruthy();
    expect(
      screen.getByText("Grafik jaringan produk belum bisa dimuat. Coba lagi sebentar."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(retried).toBe(1);
    const details = container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("Detail teknis");
    expect(details.textContent).toContain("[e2e] unmocked product_graph");
    // Raw technical text is not in the alert's main copy outside details.
    const outside = [...container.querySelectorAll("p")].filter((p) => !p.closest("details"));
    expect(outside.some((p) => p.textContent?.includes("[e2e]"))).toBe(false);
  });
});
