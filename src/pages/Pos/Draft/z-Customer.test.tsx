import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Effect, Stream } from "effect";
import type { Draft } from "~/services/transaction";
import { CustomerError } from "~/services/customer";
import { offerServiceStub } from "~/integration/service-proxy";

/**
 * The customer field is optional to the *sale*, not to the *record*: the whole
 * complaint in the audit was that a failed `customer.get.changes` returned
 * `null`, so the field disappeared and the sale was committed without a
 * customer with nothing in the UI or the log to say why. A failed read must be
 * visible and the field must stay usable.
 */
offerServiceStub({
  service: {
    customer: {
      get: {
        changes: Stream.fail({ _tag: "CustomerError", message: "database is locked" }),
      },
    },
    transaction: {
      set: {
        customer: () => Effect.void,
        customerName: () => Effect.void,
        customerPhone: () => Effect.void,
      },
      reportError: () => undefined,
    },
  },
});

const { Customer } = await import("./z-Customer");
const { pageData } = await import("../data");

const draft = {
  id: "d1",
  customerId: null,
  customerName: "",
  customerPhone: "",
} as Draft;

describe("Customer field", () => {
  test("a failed read is announced and the field stays usable", async () => {
    // The field reads the page's `customers` key; only that key fails here.
    render(
      <pageData.Provider
        sources={{
          drafts: Stream.never,
          methods: Stream.never,
          customers: Stream.fail(new CustomerError({ message: "database is locked" })),
          extras: Stream.never,
        }}
      >
        <Customer draft={draft} />
      </pageData.Provider>,
    );

    // The alert lands asynchronously: `useStream` subscribes on mount.
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Daftar pelanggan gagal dimuat");
    expect(alert.textContent).toContain("database is locked");
    // Not silently absent: the combobox is still there to type a new name into.
    expect(screen.getByPlaceholderText("Cari atau pelanggan baru")).toBeTruthy();
  });

  test("a typed customer name can be cleared with the x button", () => {
    render(
      <pageData.Provider
        sources={{
          drafts: Stream.never,
          methods: Stream.never,
          customers: Stream.make([]),
          extras: Stream.never,
        }}
      >
        <Customer draft={{ ...draft, customerName: "babay" }} />
      </pageData.Provider>,
    );

    const field = screen.getByPlaceholderText("Cari atau pelanggan baru") as HTMLInputElement;
    expect(field.value).toBe("babay");

    fireEvent.click(screen.getByRole("button", { name: "Hapus pelanggan" }));

    expect(field.value).toBe("");
  });
});
