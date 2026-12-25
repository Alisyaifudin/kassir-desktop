import { Effect, Stream } from "effect";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery, useStream } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { service } from "~/services";
import { cn } from "~/lib/utils";
import { validateBaseUrl, type SyncCheckInput, type SyncConfig } from "~/services/sync";

/** A sync needs both halves: a stored endpoint and a stored token (never raw). */
function isConfigured(config: SyncConfig): boolean {
  return config.baseUrl.trim() !== "" && config.hasToken;
}

/** What the last Cek did, rendered inline next to the buttons. */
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

/**
 * The server this device syncs with (contract §10).
 *
 * `base_url` lives in `store.json`; the bearer token is owned by the Rust vault
 * (OS keyring, or session memory when the keyring is unavailable). The webview
 * only ever receives presence/storage metadata, never the stored token value:
 * the field is password-masked and starts empty after every save. Leaving it
 * blank preserves the stored token; typing a new one rotates it.
 *
 * `Cek` asks the server at the address in the field (`GET /v2/health`). A typed
 * token is sent as a one-off override without saving; if the field is blank the
 * stored token is used. The answer is rendered inline.
 */
export function ServerForm({
  onConfigured,
}: {
  /** Reports whether a server + token are stored, so the run button can gate on it. */
  onConfigured?: (configured: boolean) => void;
}) {
  const loaded = useQuery(() => Stream.fromEffect(service.sync.config.get()), []);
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

  // Seed the fields once the stored metadata arrives, without fighting edits.
  useEffect(() => {
    if (loaded.type === "success" && metadata === null) {
      setMetadata(loaded.data);
      setBaseUrl(loaded.data.baseUrl);
    }
  }, [loaded, metadata]);

  // Parent gates manual/live sync on the saved presence metadata.
  useEffect(() => {
    if (metadata !== null) onConfigured?.(isConfigured(metadata));
  }, [metadata, onConfigured]);

  if (metadata === null) return <Spinner when />;

  const urlCheck = validateBaseUrl(baseUrl);
  const urlError = urlCheck.ok ? null : urlCheck.message;
  const canCheck =
    baseUrl.trim() !== "" && (tokenInput.trim() !== "" || metadata.hasToken);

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
      // The field already explains the address; do not repeat it as a check result.
      setCheck(null);
      return;
    }
    setChecking(true);
    setError(null);
    // The previous answer belongs to the previous fields, so it goes before the
    // request rather than sitting there looking current while the new one runs.
    setCheck(null);
    const input: SyncCheckInput = {
      baseUrl: baseUrl.trim(),
      ...(tokenInput.trim() === "" ? {} : { token: tokenInput.trim() }),
    };
    const outcome = await Effect.runPromise(
      service.sync.check(input).pipe(Effect.either),
    );
    setChecking(false);
    if (outcome._tag === "Left") {
      setCheck({ ok: false, message: outcome.left.message });
      return;
    }
    const { status, message } = outcome.right;
    setCheck({
      ok: true,
      message:
        message === "" ? `Server sehat (${status})` : `Server sehat (${status}) — ${message}`,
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

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <label className="grid grid-cols-1 gap-1 text-base sm:grid-cols-[140px_1fr] sm:items-start sm:gap-2">
        <span className="sm:pt-2">Alamat server</span>
        <div className="flex flex-col gap-1">
          <Input
            value={baseUrl}
            onChange={(event) => {
              const next = event.currentTarget.value;
              setSaved(false);
              // A check is about one endpoint; editing either field invalidates it.
              setCheck(null);
              setError(null);
              setBaseUrl(next);
            }}
            placeholder="https://kassir.example.workers.dev"
            spellCheck={false}
            autoComplete="off"
            aria-invalid={urlError === null ? undefined : true}
            aria-describedby={urlError === null ? undefined : "sync-url-error"}
            className={cn(urlError !== null && "border-destructive")}
          />
          {urlError === null ? null : (
            <p id="sync-url-error" role="alert" className="text-xs text-destructive">
              {urlError}
            </p>
          )}
        </div>
      </label>
      <label className="grid grid-cols-1 gap-1 text-base sm:grid-cols-[140px_1fr] sm:items-start sm:gap-2">
        <span className="sm:pt-2">Token</span>
        <div className="flex flex-col gap-1">
          <Input
            type="password"
            value={tokenInput}
            onChange={(event) => {
              const next = event.currentTarget.value;
              setSaved(false);
              setCheck(null);
              setTokenInput(next);
            }}
            placeholder={metadata.hasToken ? "•••••••• (tersimpan)" : "kst_…"}
            spellCheck={false}
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">
            {metadata.hasToken
              ? "Token tersimpan. Biarkan kosong untuk mempertahankan token; ketik token baru untuk mengganti."
              : "Belum ada token tersimpan. Isi token lalu klik Simpan."}
          </p>
        </div>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={saving}>
          Simpan <Spinner when={saving} />
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={verify}
          disabled={checking || !canCheck}
        >
          Cek <Spinner when={checking} />
        </Button>
        {showMigration ? (
          <Button type="button" variant="outline" onClick={migrate} disabled={migrating}>
            Pindahkan ke penyimpanan aman <Spinner when={migrating} />
          </Button>
        ) : null}
        {metadata.hasToken ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmClear(true)}
            disabled={clearing}
          >
            Hapus token
          </Button>
        ) : null}
        {saved ? <p className="text-sm text-muted-foreground">Tersimpan</p> : null}
      </div>

      <p className="text-xs text-muted-foreground">
        {tokenInput.trim() !== ""
          ? "Cek memakai token yang baru diketik (belum disimpan)."
          : metadata.hasToken
            ? "Cek memakai token tersimpan."
            : "Cek memerlukan token yang sudah tersimpan atau yang diketik di atas."}
      </p>

      <p
        role="status"
        className={
          status.tone === "ok"
            ? "text-sm text-emerald-600"
            : status.tone === "warn"
              ? "text-sm text-amber-600"
              : "text-sm text-muted-foreground"
        }
      >
        {status.label}
      </p>
      {metadata.message ? (
        <p className="text-xs text-muted-foreground">{metadata.message}</p>
      ) : null}

      {showFallback ? (
        <div className="flex flex-col gap-2 rounded-md border border-amber-500/40 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <p id="sync-plaintext-fallback-label" className="text-sm font-medium">
                Simpan token sebagai teks biasa (tidak aman)
              </p>
              <p className="text-xs text-muted-foreground">
                Nonaktif secara default. Aktifkan hanya jika penyimpanan kredensial sistem tidak
                tersedia di komputer ini. Token akan tersimpan tanpa enkripsi di store.json dan
                dapat dibaca pengguna lain di komputer yang sama.
              </p>
            </div>
            <Switch
              checked={metadata.plaintextFallback}
              onCheckedChange={(enabled) => void toggleFallback(enabled)}
              disabled={togglingFallback}
              aria-labelledby="sync-plaintext-fallback-label"
            />
          </div>
          {metadata.plaintextFallback && metadata.tokenStorage === "plaintext-optin" ? (
            <p className="text-xs text-amber-600">
              Peringatan: teks biasa aktif. Matikan opsi ini untuk menghapus salinan token dari
              store.json; token yang sedang berjalan tetap berlaku sampai aplikasi ditutup.
            </p>
          ) : metadata.plaintextFallback && metadata.tokenStorage === "os" ? (
            <p className="text-xs text-muted-foreground">
              Opsi teks biasa aktif sebagai cadangan, tetapi token saat ini sudah tersimpan aman di
              penyimpanan sistem.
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
              ? "flex items-center gap-2 text-sm text-emerald-600"
              : "flex items-center gap-2 text-sm text-red-500"
          }
        >
          {check.ok ? (
            <CircleCheck className="size-4 shrink-0" />
          ) : (
            <CircleAlert className="size-4 shrink-0" />
          )}
          {check.message}
        </p>
      )}

      <Dialog open={confirmClear} onOpenChange={(open) => setConfirmClear(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus token sinkronisasi?</DialogTitle>
            <DialogDescription>
              Token akan dihapus dari penyimpanan sistem, memori sesi, dan store.json. Sinkronisasi
              langsung akan berhenti sampai token baru disimpan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmClear(false)}
              disabled={clearing}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void clearToken()}
              disabled={clearing}
            >
              Hapus token <Spinner when={clearing} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

/** The money group's pull cursor, read once per mount (it only moves during a run). */
export function CursorLine() {
  const cursor = useStream(Stream.fromEffect(service.sync.cursor()));
  const value = cursor.type === "success" ? cursor.data : null;
  return (
    <p className="text-sm text-muted-foreground">
      {value === null || value === 0
        ? "Belum pernah sinkron"
        : `Kas & Uang terakhir menerima sampai urutan ${value}`}
    </p>
  );
}
