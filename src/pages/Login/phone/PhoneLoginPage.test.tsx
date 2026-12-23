import { beforeEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { freshTill } from "~/integration/till-harness";
import PhoneLoginPage from "./PhoneLoginPage";

beforeEach(async () => {
  const { storage } = await freshTill();
  // freshTill seeds a signed-in operator for the till screens; login tests need
  // the signed-out state so the account picker renders.
  storage.entries.delete("user");
});

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="*" element={<PhoneLoginPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("phone login", () => {
  test("allows entering with an empty password once an account is selected", async () => {
    renderLogin();
    await waitFor(() => expect(screen.getByRole("button", { name: /Raisya/ })).toBeTruthy());
    const submit = screen.getByRole("button", { name: "Masuk" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Raisya/ }));
    await waitFor(() => expect(submit.disabled).toBe(false));
    expect(screen.getByLabelText("Kata sandi")).toHaveProperty("value", "");
  });
});
