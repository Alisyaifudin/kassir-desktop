import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Effect } from "effect";
import type { AppService } from "~/services/wiring";
import type { SyncCheckInput, SyncConfig, SyncConfigPatch } from "~/services/sync";
import { offerServiceStub } from "~/integration/service-proxy";
import { ServerForm } from "./z-ServerForm";

afterEach(cleanup);

const baseConfig: SyncConfig = {
  baseUrl: "https://sync.test",
  hasToken: true,
  tokenStorage: "os",
  keyringAvailable: true,
  migrationStatus: "ok",
  plaintextFallback: false,
  message: null,
};

function stub(initial: SyncConfig = baseConfig) {
  const calls: {
    set: SyncConfigPatch[];
    migrate: number;
    check: SyncCheckInput[];
  } = { set: [], migrate: 0, check: [] };
  let config: SyncConfig = { ...initial };

  const service = {
    sync: {
      config: {
        get: () => Effect.sync(() => ({ ...config })),
        set: (patch: SyncConfigPatch) =>
          Effect.sync(() => {
            calls.set.push(patch);
            if (patch.clearToken === true) {
              config = {
                ...config,
                hasToken: false,
                tokenStorage: "none",
                migrationStatus: "none",
                message: null,
              };
            } else {
              if (patch.baseUrl !== undefined) config = { ...config, baseUrl: patch.baseUrl };
              if (patch.token !== undefined && patch.token !== "") {
                config = { ...config, hasToken: true, tokenStorage: "os", migrationStatus: "ok" };
              }
              if (patch.plaintextFallback !== undefined) {
                config = {
                  ...config,
                  plaintextFallback: patch.plaintextFallback,
                  tokenStorage: patch.plaintextFallback ? "plaintext-optin" : config.tokenStorage,
                };
              }
            }
            return { ...config };
          }),
        migrate: () =>
          Effect.sync(() => {
            calls.migrate += 1;
            return { ...config };
          }),
        deviceId: () => Effect.succeed("dev-1"),
      },
      check: (input: SyncCheckInput) =>
        Effect.sync(() => {
          calls.check.push(input);
          return { status: 200, message: "ok" };
        }),
    },
  } as unknown as AppService;

  offerServiceStub({ service });
  return { service, calls, config: () => config };
}

describe("ServerForm write-only token UX", () => {
  test("never puts the stored token in the DOM and distinguishes the stored Cek path", async () => {
    const { calls } = stub();
    const view = render(<ServerForm />);
    await waitFor(() => expect(screen.getByPlaceholderText("•••••••• (tersimpan)")).toBeTruthy());

    const input = screen.getByPlaceholderText("•••••••• (tersimpan)") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.value).toBe("");
    expect(screen.getByText(/Cek memakai token tersimpan/)).toBeTruthy();
    expect(screen.getByText(/Token tersimpan aman/)).toBeTruthy();
    expect(view.container.innerHTML).not.toContain("kst_");

    fireEvent.click(screen.getByRole("button", { name: /^Cek/ }));
    await waitFor(() => expect(screen.getByText(/Server sehat \(200\)/)).toBeTruthy());
    expect(calls.check).toEqual([{ baseUrl: "https://sync.test" }]);
  });

  test("typed token is a Cek override, and Simpan rotates then clears the field", async () => {
    const { calls } = stub();
    const view = render(<ServerForm />);
    await waitFor(() => expect(screen.getByPlaceholderText("•••••••• (tersimpan)")).toBeTruthy());

    const tokenInput = screen.getByPlaceholderText("•••••••• (tersimpan)") as HTMLInputElement;
    fireEvent.change(tokenInput, { target: { value: "kst_new_secret" } });
    expect(screen.getByText(/Cek memakai token yang baru diketik/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Cek/ }));
    await waitFor(() => expect(calls.check).toHaveLength(1));
    expect(calls.check[0]).toEqual({ baseUrl: "https://sync.test", token: "kst_new_secret" });

    fireEvent.click(screen.getByRole("button", { name: /^Simpan/ }));
    await waitFor(() => expect(calls.set).toHaveLength(1));
    expect(calls.set[0]).toEqual({ baseUrl: "https://sync.test", token: "kst_new_secret" });
    await waitFor(() => expect(tokenInput.value).toBe(""));
    // The raw token is not rendered after save either.
    expect(view.container.innerHTML).not.toContain("kst_new_secret");
  });

  test("blank token preserves the stored token when saving a new base URL", async () => {
    const { calls } = stub();
    render(<ServerForm />);
    await waitFor(() => expect(screen.getByPlaceholderText("•••••••• (tersimpan)")).toBeTruthy());

    const baseUrl = screen.getByPlaceholderText("https://kassir.example.workers.dev") as HTMLInputElement;
    fireEvent.change(baseUrl, { target: { value: "https://new.test" } });
    fireEvent.click(screen.getByRole("button", { name: /^Simpan/ }));

    await waitFor(() => expect(calls.set).toHaveLength(1));
    expect(calls.set[0]).toEqual({ baseUrl: "https://new.test" });
  });

  test("non-local http shows an inline alert and keeps values without saving", async () => {
    const { calls } = stub();
    render(<ServerForm />);
    await waitFor(() => expect(screen.getByPlaceholderText("•••••••• (tersimpan)")).toBeTruthy());

    const baseUrl = screen.getByPlaceholderText(
      "https://kassir.example.workers.dev",
    ) as HTMLInputElement;
    const token = screen.getByPlaceholderText("•••••••• (tersimpan)") as HTMLInputElement;
    fireEvent.change(baseUrl, { target: { value: "http://sync.contoh.id" } });
    fireEvent.change(token, { target: { value: "kst_new" } });

    expect(baseUrl.getAttribute("aria-invalid")).toBe("true");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(
      "Alamat server harus memakai https. http hanya diizinkan untuk server lokal.",
    );
    const cek = screen.getByRole("button", { name: /^Cek/ }) as HTMLButtonElement;
    expect(cek.disabled).toBe(false);
    fireEvent.click(cek);
    await waitFor(() => expect(calls.check).toHaveLength(0));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(cek.disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /^Simpan/ }));
    await waitFor(() => expect(calls.set).toHaveLength(0));
    expect(baseUrl.value).toBe("http://sync.contoh.id");
    expect(token.value).toBe("kst_new");
    expect(screen.queryByText("Tersimpan")).toBeNull();
  });

  test("local http is accepted without a field error", async () => {
    const { calls } = stub();
    render(<ServerForm />);
    await waitFor(() => expect(screen.getByPlaceholderText("•••••••• (tersimpan)")).toBeTruthy());
    const baseUrl = screen.getByPlaceholderText(
      "https://kassir.example.workers.dev",
    ) as HTMLInputElement;
    fireEvent.change(baseUrl, { target: { value: "http://127.0.0.1:8877/api" } });
    expect(baseUrl.getAttribute("aria-invalid")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Cek/ }));
    await waitFor(() => expect(calls.check).toHaveLength(1));
    expect(calls.check[0]).toEqual({ baseUrl: "http://127.0.0.1:8877/api" });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Simpan/ }));
    await waitFor(() => expect(calls.set).toHaveLength(1));
    expect(calls.set[0]).toEqual({ baseUrl: "http://127.0.0.1:8877/api" });
  });

  test("shows the Indonesian insecure opt-in warning and toggles the fallback", async () => {
    const { calls } = stub({
      ...baseConfig,
      hasToken: false,
      tokenStorage: "none",
      keyringAvailable: false,
      migrationStatus: "none",
    });
    render(<ServerForm />);
    await waitFor(() => expect(screen.getByText(/Simpan token sebagai teks biasa/)).toBeTruthy());

    const switchButton = screen.getByRole("switch", {
      name: "Simpan token sebagai teks biasa (tidak aman)",
    });
    expect(switchButton.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/tanpa enkripsi di store.json/)).toBeTruthy();

    fireEvent.click(switchButton);
    await waitFor(() => expect(calls.set).toEqual([{ plaintextFallback: true }]));
    await waitFor(() => expect(switchButton.getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByText(/Peringatan: teks biasa aktif/)).toBeTruthy();
  });

  test("legacy plaintext exposes the migration action", async () => {
    const { calls } = stub({
      ...baseConfig,
      tokenStorage: "legacy",
      keyringAvailable: false,
      migrationStatus: "blocked",
      message: "Token lama masih teks biasa.",
    });
    render(<ServerForm />);
    await waitFor(() => expect(screen.getByText("Token lama masih teks biasa.")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /Pindahkan ke penyimpanan aman/ }));
    await waitFor(() => expect(calls.migrate).toBe(1));
  });

  test("Hapus token is a separate confirmed action", async () => {
    const { calls } = stub();
    render(<ServerForm />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Hapus token" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Hapus token" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Token akan dihapus/)).toBeTruthy();
    // Nothing is cleared until the confirmation button is pressed.
    expect(calls.set).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: /Hapus token/ }));
    await waitFor(() => expect(calls.set).toEqual([{ clearToken: true }]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hapus token" })).toBeNull());
  });
});
