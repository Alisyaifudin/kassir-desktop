import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Section } from "./z-Section";

afterEach(cleanup);

describe("product form section help", () => {
  test("hides the section description behind a question mark popover", async () => {
    render(
      <Section title="Listing" description="Nama listing mengikuti nama produk.">
        <p>Isi listing</p>
      </Section>,
    );

    expect(screen.queryByText("Nama listing mengikuti nama produk.")).toBeNull();
    const help = screen.getByRole("button", { name: "Info Listing" });
    expect(help.getAttribute("title")).toBe("Info Listing");

    fireEvent.click(help);
    expect(await screen.findByText("Nama listing mengikuti nama produk.")).toBeTruthy();
  });

  test("does not draw a help button when a section has no description", () => {
    render(
      <Section title="Info">
        <p>Isi info</p>
      </Section>,
    );

    expect(screen.queryByRole("button", { name: /Info Info/ })).toBeNull();
  });
});
