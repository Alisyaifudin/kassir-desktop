import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { freshTill } from "~/integration/till-harness";
import { NewCustomer } from "./Customer/z-NewCustomer";
import { NewItem } from "./Social/z-NewItem";
import { NewBtn } from "./Category/z-NewBtn";
import { NewPocket } from "./Money/z-NewPocket";
import { PhoneCustomerPage } from "./Customer/phone/PhonePage";
import { PhoneSocialPage } from "./Social/phone/PhonePage";
import { PhoneMoneyPage } from "./Money/phone/MoneyPage";

beforeEach(async () => {
  await freshTill();
});

afterEach(cleanup);

async function clickAndOpen(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  return dialog;
}

describe("required-empty forms disable the primary submit", () => {
  test("desktop add dialogs enable only once required text is filled", async () => {
    const customer = render(<NewCustomer />);
    let dialog = await clickAndOpen("Tambah Pelanggan");
    let submit = within(dialog).getByRole("button", { name: /Tambahkan/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("Nama"), { target: { value: "Siti" } });
    await waitFor(() => expect(submit.disabled).toBe(false));
    customer.unmount();

    const social = render(<NewItem />);
    dialog = await clickAndOpen("Tambah");
    submit = within(dialog).getByRole("button", { name: "Tambah" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("Nama Kontak"), {
      target: { value: "WA" },
    });
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("Isian Kontak"), {
      target: { value: "0812" },
    });
    await waitFor(() => expect(submit.disabled).toBe(false));
    social.unmount();

    const category = render(<NewBtn />);
    dialog = await clickAndOpen("Tambah");
    submit = within(dialog).getByRole("button", { name: "Tambah" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("Nama"), { target: { value: "Minuman" } });
    await waitFor(() => expect(submit.disabled).toBe(false));
    category.unmount();

    const pocket = render(<NewPocket />);
    dialog = await clickAndOpen("Tambah kantong baru");
    submit = within(dialog).getByRole("button", { name: "Tambah" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Nama"), { target: { value: "Kas" } });
    await waitFor(() => expect(submit.disabled).toBe(false));
    pocket.unmount();
  });

  test("phone add sheets enable only once required text is filled", async () => {
    const customer = render(
      <MemoryRouter>
        <PhoneCustomerPage />
      </MemoryRouter>,
    );
    let dialog = await clickAndOpen("Tambah Pelanggan");
    let submit = within(dialog).getByRole("button", { name: /Tambahkan/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("Nama pelanggan"), {
      target: { value: "Siti" },
    });
    await waitFor(() => expect(submit.disabled).toBe(false));
    customer.unmount();

    const social = render(
      <MemoryRouter>
        <PhoneSocialPage />
      </MemoryRouter>,
    );
    dialog = await clickAndOpen("Tambah Kontak");
    submit = within(dialog).getByRole("button", { name: "Tambah" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("mis. WhatsApp"), {
      target: { value: "WA" },
    });
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByPlaceholderText("Nomor atau tautan"), {
      target: { value: "0812" },
    });
    await waitFor(() => expect(submit.disabled).toBe(false));
    social.unmount();

    const money = render(
      <MemoryRouter>
        <PhoneMoneyPage />
      </MemoryRouter>,
    );
    dialog = await clickAndOpen("Tambah kantong");
    submit = within(dialog).getByRole("button", { name: /Tambah/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Nama"), { target: { value: "Kas" } });
    await waitFor(() => expect(submit.disabled).toBe(false));
    money.unmount();
  });
});
