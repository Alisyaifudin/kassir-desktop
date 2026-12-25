import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Effect, Stream } from "effect";
import { offerServiceStub } from "~/integration/service-proxy";
import {
  LIVE_IDLE,
  SYNC_IDLE,
  type SyncCheckInput,
  type SyncConfig,
  type SyncConfigPatch,
} from "~/services/sync";
import { PhoneSyncPage } from "./SyncPage";

afterEach(cleanup);

function stub(initial: SyncConfig) {
  const calls: SyncConfigPatch[] = [];
  const checks: SyncCheckInput[] = [];
  let config = { ...initial };
  offerServiceStub({
    service: {
      sync: {
        config: {
          get: () => Effect.sync(() => ({ ...config })),
          set: (patch: SyncConfigPatch) =>
            Effect.sync(() => {
              calls.push(patch);
              if (patch.baseUrl !== undefined) config = { ...config, baseUrl: patch.baseUrl };
              if (patch.token !== undefined && patch.token !== "") {
                config = { ...config, hasToken: true, tokenStorage: "os" };
              }
              return { ...config };
            }),
          migrate: () => Effect.succeed(config),
        },
        check: (input: SyncCheckInput) =>
          Effect.sync(() => {
            checks.push(input);
            return { status: 200, message: "" };
          }),
        state: Stream.make(SYNC_IDLE),
        live: {
          changes: Stream.make(LIVE_IDLE),
          set: () => Effect.succeed(LIVE_IDLE),
        },
      },
    },
  });
  return { calls, checks };
}

describe("phone sync URL validation", () => {
  test("non-local http stays in the fields with an inline alert and never saves", async () => {
    const { calls, checks } = stub({
      baseUrl: "https://sync.test",
      hasToken: false,
      tokenStorage: "none",
      keyringAvailable: true,
      migrationStatus: "none",
      plaintextFallback: false,
      message: null,
    });
    render(<PhoneSyncPage />);
    const url = (await screen.findByLabelText("Alamat server")) as HTMLInputElement;
    const token = screen.getByPlaceholderText("Tempel token di sini") as HTMLInputElement;
    expect(screen.queryByRole("button", { name: "Hapus token" })).toBeNull();

    fireEvent.change(url, { target: { value: "http://sync.contoh.id" } });
    fireEvent.change(token, { target: { value: "kst_new" } });
    expect(url.getAttribute("aria-invalid")).toBe("true");
    expect(url.className).toContain("border-destructive");
    expect(screen.getByRole("alert").textContent).toBe(
      "Alamat server harus memakai https. http hanya diizinkan untuk server lokal.",
    );

    const cek = screen.getByRole("button", { name: /^Cek/ }) as HTMLButtonElement;
    expect(cek.disabled).toBe(false);
    fireEvent.click(cek);
    await waitFor(() => expect(checks).toHaveLength(0));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText(
      "Alamat server harus memakai https. http hanya diizinkan untuk server lokal.",
    )).toBeTruthy();
    expect(cek.disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /^Simpan/ }));
    await waitFor(() => expect(calls).toHaveLength(0));
    expect(url.value).toBe("http://sync.contoh.id");
    expect(token.value).toBe("kst_new");
    expect(screen.queryByText("Tersimpan")).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus token" })).toBeNull();
  });

  test("local http Cek and save still run with no field alert", async () => {
    const { calls, checks } = stub({
      baseUrl: "https://sync.test",
      hasToken: false,
      tokenStorage: "none",
      keyringAvailable: true,
      migrationStatus: "none",
      plaintextFallback: false,
      message: null,
    });
    render(<PhoneSyncPage />);
    const url = (await screen.findByLabelText("Alamat server")) as HTMLInputElement;
    const token = screen.getByPlaceholderText("Tempel token di sini") as HTMLInputElement;
    fireEvent.change(url, { target: { value: "http://127.0.0.1:8877/api" } });
    fireEvent.change(token, { target: { value: "kst_new" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Cek/ }));
    await waitFor(() => expect(checks).toHaveLength(1));
    expect(checks[0]).toEqual({ baseUrl: "http://127.0.0.1:8877/api", token: "kst_new" });
    expect(await screen.findByText("Server sehat (200)")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Simpan/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ baseUrl: "http://127.0.0.1:8877/api", token: "kst_new" });
  });
});
