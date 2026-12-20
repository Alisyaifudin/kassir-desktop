/**
 * The sync-token vault boundary.
 *
 * Rust owns the OS keyring entry and the active session token. This service is
 * the thin IPC wrapper plus an in-memory implementation used by tests and the
 * browser harness, so production code never needs a real keyring in CI.
 *
 * Nothing here returns a stored token to the UI: `config.get` only ever sees
 * presence/storage metadata. A token crosses this boundary only when the
 * operator typed a new one to save or (for `check`) to try without saving it.
 */
import { invoke } from "@tauri-apps/api/core";
import { Context, Data, Effect, Layer } from "effect";
import type { TokenStorage } from ".";

export type VaultStatus = {
  /** True when an active token exists in the OS vault or session memory. */
  stored: boolean;
  storage: TokenStorage;
  keyringAvailable: boolean;
  message: string | null;
};

export type TokenSource = "memory" | "legacy" | "plaintext-optin";

export class TokenVaultError extends Data.TaggedError("TokenVaultError")<{
  message: string;
  code?: string;
}> {}

export type SyncTokenVault = {
  /** Reads the OS keyring once and caches the active token in Rust memory. */
  load: () => Effect.Effect<VaultStatus, TokenVaultError>;
  /** Writes, reads back and verifies the OS keyring entry (rotation safe). */
  store: (token: string) => Effect.Effect<VaultStatus, TokenVaultError>;
  /** Adopts a legacy/opt-in/plaintext token into session memory only. */
  adopt: (token: string, source: TokenSource) => Effect.Effect<VaultStatus, TokenVaultError>;
  /** Moves the active session token into the OS keyring. */
  promoteMemory: () => Effect.Effect<VaultStatus, TokenVaultError>;
  /** Clears session memory and deletes the OS keyring entry. */
  clear: () => Effect.Effect<VaultStatus, TokenVaultError>;
  /** Owner-only permissions on store.json (Unix; no-op on Windows). */
  secureStoreFile: () => Effect.Effect<void, TokenVaultError>;
};

export class SyncTokenVaultService extends Context.Tag("SyncTokenVaultService")<
  SyncTokenVaultService,
  SyncTokenVault
>() {}

function normalizeVaultError(error: unknown): TokenVaultError {
  if (typeof error === "object" && error !== null) {
    const candidate = error as { code?: unknown; message?: unknown };
    if (typeof candidate.message === "string") {
      return new TokenVaultError({
        message: candidate.message,
        code: typeof candidate.code === "string" ? candidate.code : undefined,
      });
    }
  }
  return new TokenVaultError({
    message: "Penyimpanan token gagal diakses.",
    code: "vault_error",
  });
}

async function vaultCommand<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(name, args);
  } catch (error) {
    throw normalizeVaultError(error);
  }
}

export const SyncTokenVaultLive = Layer.succeed(SyncTokenVaultService, {
  load: () =>
    Effect.tryPromise({
      try: () => vaultCommand<VaultStatus>("sync_token_load"),
      catch: normalizeVaultError,
    }),
  store: (token) =>
    Effect.tryPromise({
      try: () => vaultCommand<VaultStatus>("sync_token_store", { token }),
      catch: normalizeVaultError,
    }),
  adopt: (token, source) =>
    Effect.tryPromise({
      try: () => vaultCommand<VaultStatus>("sync_token_adopt", { token, source }),
      catch: normalizeVaultError,
    }),
  promoteMemory: () =>
    Effect.tryPromise({
      try: () => vaultCommand<VaultStatus>("sync_token_promote_memory"),
      catch: normalizeVaultError,
    }),
  clear: () =>
    Effect.tryPromise({
      try: () => vaultCommand<VaultStatus>("sync_token_clear"),
      catch: normalizeVaultError,
    }),
  secureStoreFile: () =>
    Effect.tryPromise({
      try: () => vaultCommand<void>("sync_token_secure_store_file"),
      catch: normalizeVaultError,
    }),
});

/** Mutatable test controls for the in-memory vault. */
export type MemoryVaultState = {
  osToken: string | null;
  activeToken: string | null;
  storage: TokenStorage;
  keyringAvailable: boolean;
  message: string | null;
  failStore: boolean;
  failVerify: boolean;
  failDelete: boolean;
  failSecure: boolean;
};

export type MemoryVaultOptions = {
  initialOsToken?: string | null;
  keyringAvailable?: boolean;
};

/**
 * A deterministic in-memory stand-in for the OS keyring plus Rust session cache.
 * Used by unit/integration tests and the e2e browser harness; never touches a
 * real platform credential store.
 */
export function makeMemoryTokenVault(options: MemoryVaultOptions = {}) {
  const state: MemoryVaultState = {
    osToken: options.initialOsToken ?? null,
    activeToken: null,
    storage: "none",
    keyringAvailable: options.keyringAvailable ?? true,
    message: null,
    failStore: false,
    failVerify: false,
    failDelete: false,
    failSecure: false,
  };

  const status = (): VaultStatus => ({
    stored: state.activeToken !== null,
    storage: state.storage,
    keyringAvailable: state.keyringAvailable,
    message: state.message,
  });

  const unavailable = () =>
    new TokenVaultError({
      message: "Penyimpanan aman sistem tidak dapat diakses.",
      code: "keyring_unavailable",
    });

  const storeInternal = (token: string): VaultStatus => {
    if (!state.keyringAvailable) throw unavailable();
    if (state.failStore) {
      throw new TokenVaultError({
        message: "Penyimpanan aman sistem menolak operasi token.",
        code: "keyring_failed",
      });
    }
    const previous = state.osToken;
    state.osToken = token;
    if (state.failVerify) {
      state.osToken = previous;
      throw new TokenVaultError({
        message: "Token gagal diverifikasi setelah disimpan ke penyimpanan aman.",
        code: "verification_failed",
      });
    }
    state.activeToken = token;
    state.storage = "os";
    state.keyringAvailable = true;
    state.message = null;
    return status();
  };

  const vault: SyncTokenVault = {
    load: () =>
      Effect.sync(() => {
        if (!state.keyringAvailable) {
          if (state.activeToken === null) {
            state.storage = "none";
          }
          state.message = "Penyimpanan aman sistem tidak dapat diakses.";
          return status();
        }
        if (state.osToken !== null) {
          state.activeToken = state.osToken;
          state.storage = "os";
          state.message = null;
        } else if (state.storage === "os" || state.activeToken === null) {
          state.activeToken = null;
          state.storage = "none";
          state.message = null;
        }
        return status();
      }),
    store: (token) =>
      Effect.try({
        try: () => storeInternal(token),
        catch: normalizeVaultError,
      }),
    adopt: (token, source) =>
      Effect.sync(() => {
        state.activeToken = token;
        state.storage = source;
        return status();
      }),
    promoteMemory: () =>
      Effect.try({
        try: () => {
          if (state.activeToken === null) return status();
          return storeInternal(state.activeToken);
        },
        catch: normalizeVaultError,
      }),
    clear: () =>
      Effect.sync(() => {
        state.activeToken = null;
        state.storage = "none";
        if (state.failDelete || !state.keyringAvailable) {
          state.keyringAvailable = false;
          state.message =
            "Token di memori dihapus, tetapi penyimpanan aman sistem tidak dapat dibersihkan: Penyimpanan aman sistem tidak dapat diakses.";
          return status();
        }
        state.osToken = null;
        state.message = null;
        return status();
      }),
    secureStoreFile: () =>
      state.failSecure
        ? Effect.fail(
            new TokenVaultError({
              message: "Izin aman untuk store.json tidak dapat diterapkan.",
              code: "store_file_permission_failed",
            }),
          )
        : Effect.void,
  };

  return { vault, state };
}

/** Fresh in-memory vault per layer construction (tests/e2e need no OS keyring). */
export const SyncTokenVaultMemoryLive = Layer.effect(
  SyncTokenVaultService,
  Effect.sync(() => makeMemoryTokenVault().vault),
);
