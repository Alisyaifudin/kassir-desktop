import { Effect, Stream } from "effect";
import { CircleAlert, CircleCheck, RefreshCw, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useSyncRun } from "~/components/sync/use-sync";
import { SyncLog } from "~/components/sync/z-Log";
import { ActiveBar, GROUP_LABEL, PHASE_LABEL, summaryOf } from "~/components/sync/z-Progress";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { cn } from "~/lib/utils";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { service } from "~/services";
import {
  SYNC_GROUPS,
  type LiveStatus,
  type SyncCheckInput,
  type SyncConfig,
  validateBaseUrl,
} from "~/services/sync";
import { useLiveSync } from "../Sync/use-live-sync";
import {
  PhoneCard,
  PhoneField,
  PhonePasswordField,
  PhoneSwitchRow,
} from "./PhoneControls";

function isConfigured(config: SyncConfig): boolean {
  return config.baseUrl.trim() !== "" && config.hasToken;
}

type CheckResult = { ok: boolean; message: string };

function statusOf(config: SyncConfig): { label: string; tone: "ok" | "warn" | "muted" } {
  if (config.tokenStorage === "os") {
    return { label: "Token tersimpan aman di penyimpanan kredensial sistem.", tone: "ok" };
  }
  if (config.tokenStorage === "memory") {
    return {
      label:
        "Penyimpanan aman sistem tidak tersedia. Token hanya berlaku sampai aplikasi ditutup dan tidak ditulis ke store.json.",
      tone: "warn",
    };
  }
  if (config.tokenStorage === "legacy") {
    return {
      label:
        "Token lama masih tersimpan sebagai teks biasa di store.json dan belum dapat dipindahkan ke penyimpanan aman sistem.",
      tone: "warn",
    };
  }
  if (config.tokenStorage === "plaintext-optin") {
    return {
      label:
        "Penyimpanan aman sistem tidak tersedia. Token disimpan sebagai teks biasa di store.json karena opsi teks biasa diaktifkan.",
      tone: "warn",
    };
  }
  return { label: "Belum ada token tersimpan.", tone: "muted" };
}

const LIVE_STATUS_LABEL: Record<LiveStatus, string> = {
  off: "Mati",
  connecting: "Menghubungkan…",
  connected: "Terhubung",
  reconnecting: "Mencoba tersambung ulang…",
  unauthorized: "Token ditolak — periksa token di atas",
  unsupported: "Server ini tidak mendukung sinkronisasi langsung",
};

export function PhoneSyncPage() {
  const [attempt, setAttempt] = useState(0);
  const loaded = useQuery(() => Stream.fromEffect(service.sync.config.get()), [attempt]);

  const [metadata, setMetadata] = useState<SyncConfig | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [togglingFallback, setTogglingFallback] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loaded.type === "success" && metadata === null) {
      setMetadata(loaded.data);
      setBaseUrl(loaded.data.baseUrl);
    }
  }, [loaded, metadata]);

  if (loaded.type === "error") {
    return (
      <div className="flex min-h-full flex-1 flex-col px-4 py-4">
        <PhoneErrorState
          className="mx-0 my-0"
          title="Sinkronisasi bermasalah"
          description="Konfigurasi sinkronisasi gagal dimuat."
          detail={loaded.error.message}
          onRetry={() => setAttempt((current) => current + 1)}
        />
      </div>
    );
  }

  if (metadata === null) {
    return (
      <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-2 px-4 py-4">
        <Spinner when />
        <p className="text-sm text-muted-foreground">Memuat konfigurasi sinkronisasi…</p>
      </div>
    );
  }

  const urlCheck = validateBaseUrl(baseUrl);
  const urlError = urlCheck.ok ? null : urlCheck.message;
  const dirty = baseUrl.trim() !== metadata.baseUrl || tokenInput.trim() !== "";
  const canCheck =
    baseUrl.trim() !== "" && (tokenInput.trim() !== "" || metadata.hasToken);
  const status = statusOf(metadata);
  const showMigration =
    metadata.tokenStorage === "legacy" ||
    metadata.tokenStorage === "plaintext-optin" ||
    metadata.migrationStatus === "blocked" ||
    metadata.migrationStatus === "scrub-pending";
  const showFallback =
    !metadata.keyringAvailable ||
    metadata.plaintextFallback ||
    metadata.tokenStorage === "legacy" ||
    metadata.tokenStorage === "plaintext-optin";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (metadata === null) return;
    const check = validateBaseUrl(baseUrl);
    if (!check.ok) {
      setSaved(false);
      setCheck(null);
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    setCheck(null);
    const patch = {
      baseUrl: baseUrl.trim(),
      ...(tokenInput.trim() === "" ? {} : { token: tokenInput.trim() }),
    };
    const outcome = await Effect.runPromise(
      service.sync.config.set(patch).pipe(Effect.either),
    );
    setSaving(false);
    if (outcome._tag === "Left") {
      setError(outcome.left.message);
      return;
    }
    setMetadata(outcome.right);
    setBaseUrl(outcome.right.baseUrl);
    setTokenInput("");
    setSaved(true);
  }

  async function verify() {
    const urlCheck = validateBaseUrl(baseUrl);
    if (!urlCheck.ok) {
      setError(null);
      setCheck(null);
      return;
    }
    setChecking(true);
    setError(null);
    setCheck(null);
    const input: SyncCheckInput = {
      baseUrl: baseUrl.trim(),
      ...(tokenInput.trim() === "" ? {} : { token: tokenInput.trim() }),
    };
    const outcome = await Effect.runPromise(service.sync.check(input).pipe(Effect.either));
    setChecking(false);
    if (outcome._tag === "Left") {
      setCheck({ ok: false, message: outcome.left.message });
      return;
    }
    const { status: healthStatus, message } = outcome.right;
    setCheck({
      ok: true,
      message:
        message === ""
          ? `Server sehat (${healthStatus})`
          : `Server sehat (${healthStatus}) — ${message}`,
    });
  }

  async function migrate() {
    setMigrating(true);
    setError(null);
    const outcome = await Effect.runPromise(
      service.sync.config.migrate().pipe(Effect.either),
    );
    setMigrating(false);
    if (outcome._tag === "Left") {
      setError(outcome.left.message);
      return;
    }
    setMetadata(outcome.right);
  }

  async function toggleFallback(enabled: boolean) {
    setTogglingFallback(true);
    setError(null);
    const outcome = await Effect.runPromise(
      service.sync.config.set({ plaintextFallback: enabled }).pipe(Effect.either),
    );
    setTogglingFallback(false);
    if (outcome._tag === "Left") {
      setError(outcome.left.message);
      return;
    }
    setMetadata(outcome.right);
  }

  async function clearToken() {
    setClearing(true);
    setError(null);
    const outcome = await Effect.runPromise(
      service.sync.config.set({ clearToken: true }).pipe(Effect.either),
    );
    setClearing(false);
    setConfirmClear(false);
    if (outcome._tag === "Left") {
      setError(outcome.left.message);
      return;
    }
    setMetadata(outcome.right);
    setBaseUrl(outcome.right.baseUrl);
    setTokenInput("");
    setCheck(null);
    setSaved(false);
  }

  const configured = isConfigured(metadata);
  const tokenDirty = tokenInput.trim() !== "";

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4 px-4 py-4 pb-6">
        <p className="text-sm text-muted-foreground">
          Hubungkan aplikasi ke server dan kirim data
        </p>

        <PhoneCard title="1. Server">
          <form onSubmit={save} className="flex flex-col gap-4">
            <PhoneField label="Alamat server" htmlFor="phone-sync-url">
              <Input
                id="phone-sync-url"
                value={baseUrl}
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  setSaved(false);
                  setCheck(null);
                  setError(null);
                  setBaseUrl(next);
                }}
                placeholder="https://kassir.example.workers.dev"
                spellCheck={false}
                autoComplete="off"
                aria-invalid={urlError === null ? undefined : true}
                aria-describedby={urlError === null ? undefined : "phone-sync-url-error"}
                className={cn(
                  "min-h-11 w-full rounded-xl",
                  urlError !== null && "border-destructive",
                )}
              />
              {urlError === null ? null : (
                <p id="phone-sync-url-error" role="alert" className="text-xs text-destructive">
                  {urlError}
                </p>
              )}
            </PhoneField>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="phone-sync-token" className="text-sm font-medium">
                  Token
                </label>
                {tokenDirty ? (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    Belum disimpan
                  </span>
                ) : null}
              </div>
              <PhonePasswordField
                id="phone-sync-token"
                name="token"
                value={tokenInput}
                onChange={(next) => {
                  setSaved(false);
                  setCheck(null);
                  setTokenInput(next);
                }}
                disabled={saving}
                placeholder={metadata.hasToken ? "•••••••• (tersimpan)" : "Tempel token di sini"}
              />
              <p className="text-xs text-muted-foreground">
                {tokenDirty
                  ? metadata.hasToken
                    ? "Token baru belum disimpan — klik Simpan untuk mengganti token tersimpan."
                    : "Token baru belum disimpan — klik Simpan untuk menyimpan."
                  : metadata.hasToken
                    ? "Biarkan kosong untuk mempertahankan token; ketik token baru untuk mengganti."
                    : "Belum ada token tersimpan. Isi token lalu klik Simpan."}
              </p>
            </div>

            <div className="flex items-center gap-2 text-sm">
              {tokenDirty ? (
                <>
                  <span aria-hidden="true" className="size-2 rounded-full bg-amber-500" />
                  <span role="status" className="text-amber-700 dark:text-amber-400">
                    Token belum disimpan — klik Simpan.
                  </span>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className={
                      status.tone === "ok"
                        ? "size-2 rounded-full bg-emerald-500"
                        : status.tone === "warn"
                          ? "size-2 rounded-full bg-amber-500"
                          : "size-2 rounded-full bg-muted-foreground/50"
                    }
                  />
                  <span
                    role="status"
                    className={
                      status.tone === "ok"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : status.tone === "warn"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground"
                    }
                  >
                    {status.label}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                className="min-h-11 w-full"
                disabled={saving || !dirty}
              >
                Simpan <Spinner when={saving} />
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full"
                onClick={() => void verify()}
                disabled={checking || !canCheck}
              >
                Cek <Spinner when={checking} />
              </Button>
              {showMigration ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
                  onClick={() => void migrate()}
                  disabled={migrating}
                >
                  Pindahkan ke penyimpanan aman <Spinner when={migrating} />
                </Button>
              ) : null}
              {metadata.hasToken ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full border-destructive/40 text-destructive"
                  onClick={() => setConfirmClear(true)}
                  disabled={clearing}
                >
                  Hapus token
                </Button>
              ) : null}
              {saved ? (
                <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
                  Tersimpan
                </p>
              ) : null}
            </div>

            {tokenDirty || metadata.hasToken ? (
              <p className="text-xs text-muted-foreground">
                {tokenDirty
                  ? "Cek memakai token yang baru diketik (belum disimpan)."
                  : "Cek memakai token tersimpan."}
              </p>
            ) : null}

            {metadata.message ? (
              <p className="text-xs text-muted-foreground">{metadata.message}</p>
            ) : null}

            {showFallback ? (
              <div className="flex flex-col gap-2 rounded-xl border border-amber-500/40 p-3">
                <PhoneSwitchRow
                  label="Simpan token sebagai teks biasa (tidak aman)"
                  description="Nonaktif secara default. Aktifkan hanya jika penyimpanan kredensial sistem tidak tersedia di komputer ini. Token akan tersimpan tanpa enkripsi di store.json dan dapat dibaca pengguna lain di komputer yang sama."
                  checked={metadata.plaintextFallback}
                  disabled={togglingFallback}
                  onChange={(enabled) => void toggleFallback(enabled)}
                />
                {metadata.plaintextFallback &&
                metadata.tokenStorage === "plaintext-optin" ? (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Peringatan: teks biasa aktif. Matikan opsi ini untuk menghapus salinan token
                    dari store.json; token yang sedang berjalan tetap berlaku sampai aplikasi
                    ditutup.
                  </p>
                ) : metadata.plaintextFallback && metadata.tokenStorage === "os" ? (
                  <p className="text-xs text-muted-foreground">
                    Opsi teks biasa aktif sebagai cadangan, tetapi token saat ini sudah tersimpan
                    aman di penyimpanan sistem.
                  </p>
                ) : null}
              </div>
            ) : null}

            {error === null || error === urlError ? null : <TextError>{error}</TextError>}
            {check === null ? null : (
              <p
                role={check.ok ? "status" : "alert"}
                className={
                  check.ok
                    ? "flex items-start gap-2 text-sm text-emerald-600 dark:text-emerald-400"
                    : "flex items-start gap-2 text-sm text-destructive"
                }
              >
                {check.ok ? (
                  <CircleCheck className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <CircleAlert className="mt-0.5 size-4 shrink-0" />
                )}
                <span className="min-w-0 break-words">{check.message}</span>
              </p>
            )}
          </form>
        </PhoneCard>

        <PhoneRunCard configured={configured} />
        <PhoneLiveCard configured={configured} />

        <PhoneSheet
          open={confirmClear}
          onOpenChange={setConfirmClear}
          title="Hapus token sinkronisasi?"
          description="Token akan dihapus dari penyimpanan sistem, memori sesi, dan store.json. Sinkronisasi langsung akan berhenti sampai token baru disimpan."
          footer={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1"
                onClick={() => setConfirmClear(false)}
                disabled={clearing}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-11 flex-1"
                onClick={() => void clearToken()}
                disabled={clearing}
              >
                Hapus token <Spinner when={clearing} />
              </Button>
            </div>
          }
        >
          <p className="text-sm text-muted-foreground">
            Token tersimpan akan dihapus permanen dari perangkat ini.
          </p>
        </PhoneSheet>
      </div>
    </div>
  );
}

function PhoneRunCard({ configured }: { configured: boolean }) {
  const { state, running, start, cancel } = useSyncRun();
  const summary = summaryOf(state);

  return (
    <PhoneCard title="2. Sinkronisasi">
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          className="min-h-11 w-full"
          onClick={() => start("sync")}
          disabled={running || !configured}
        >
          <RefreshCw className="size-4" />
          Sinkronisasi
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full"
          onClick={() => start("reset")}
          disabled={running || !configured}
        >
          <RotateCcw className="size-4" />
          Sinkronisasi Ulang
        </Button>
        {running ? (
          <Button type="button" variant="ghost" className="min-h-11 w-full" onClick={cancel}>
            <X className="size-4" />
            Batal
          </Button>
        ) : null}
      </div>

      {configured ? null : (
        <p className="text-sm text-muted-foreground">
          Butuh token tersimpan. Isi alamat server dan token di atas, lalu simpan.
        </p>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-sm">
          {state.message === "" ? PHASE_LABEL[state.status] : state.message}
        </p>
        <ActiveBar groups={state.groups} />
      </div>

      <details className="rounded-xl border bg-muted/20 px-3 py-1 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          {SYNC_GROUPS.length} grup data
        </summary>
        <ul className="flex flex-col gap-1 pb-2 text-xs text-muted-foreground">
          {SYNC_GROUPS.map((group) => (
            <li key={group}>{GROUP_LABEL[group] ?? group}</li>
          ))}
        </ul>
      </details>

      <SyncLog logs={state.logs} dropped={state.logsDropped} className="h-48" />

      {summary === null ? null : <p className="text-sm text-muted-foreground">{summary}</p>}
      {state.report !== null && (state.report.pending > 0 || state.report.orphans > 0) ? (
        <p className="text-sm text-muted-foreground">
          {state.report.pending > 0
            ? `${state.report.pending} baris uang menunggu kas yang belum masuk`
            : null}
          {state.report.pending > 0 && state.report.orphans > 0 ? " · " : null}
          {state.report.orphans > 0
            ? `${state.report.orphans} baris tersembunyi karena induknya dihapus`
            : null}
        </p>
      ) : null}
      <TextError>{state.error}</TextError>
      <details className="rounded-xl border bg-muted/20 px-3 py-1 text-xs text-muted-foreground">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground">
          Cara kerja sinkronisasi
        </summary>
        <p className="pb-2">
          Satu putaran penuh: unduh perubahan, simpan sekaligus, lalu unggah — untuk kas, pelanggan,
          pemasok, metode pembayaran, media sosial, biaya tambahan, produk dan stok, paket combo,
          serta catatan transaksi. Sinkronisasi Ulang mengosongkan posisi unduh lalu memeriksa ulang
          seluruh data lokal terhadap server.
        </p>
      </details>
    </PhoneCard>
  );
}

function PhoneLiveCard({ configured }: { configured: boolean }) {
  const { live, enabled, pending, error, toggle } = useLiveSync();

  return (
    <PhoneCard title="3. Sinkronisasi Langsung">
      <PhoneSwitchRow
        label="Sinkronisasi langsung"
        description="Opsional: aplikasi terhubung langsung ke server agar perubahan data terkirim segera, tanpa menunggu sinkronisasi manual berikutnya."
        checked={enabled}
        disabled={pending}
        onChange={(on) => toggle(on)}
      />
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        Status: {LIVE_STATUS_LABEL[live.connection]}
      </p>
      {live.message ? <p className="text-sm text-muted-foreground">{live.message}</p> : null}
      {configured ? null : (
        <p className="text-sm text-muted-foreground">
          Sinkronisasi langsung baru berjalan setelah alamat server dan token tersimpan di atas.
        </p>
      )}
      <TextError>{error?.message ?? null}</TextError>
      <p className="text-xs text-muted-foreground">
        Sinkronisasi langsung memakai server dan token yang sama dengan panel di atas.
      </p>
    </PhoneCard>
  );
}
