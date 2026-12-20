import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Switch } from "~/components/ui/switch";
import type { LiveStatus } from "~/services/sync";
import { useLiveSync } from "./use-live-sync";

const STATUS_LABEL: Record<LiveStatus, string> = {
  off: "Mati",
  connecting: "Menghubungkan…",
  connected: "Terhubung",
  reconnecting: "Mencoba tersambung ulang…",
  unauthorized: "Token ditolak — periksa token di atas",
  unsupported: "Server ini tidak mendukung sinkronisasi langsung",
};

/**
 * Live sync: changes leave as they happen, over a direct connection.
 *
 * Opt-in and separate from manual sync above: the server wakes this device the
 * moment a change is committed, and local edits leave after a short debounce
 * instead of waiting for the next manual run. Everything here saves on click, so
 * there is no Simpan to forget.
 */
export function LivePanel({ configured }: { configured: boolean }) {
  const { live, enabled, pending, error, toggle } = useLiveSync();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-2">
            <p id="live-sync-label" className="text-base font-semibold">
              Sinkronisasi langsung
            </p>
            <Spinner when={pending} />
          </div>
          <p className="text-sm text-muted-foreground">
            Opsional: aplikasi terhubung langsung ke server agar perubahan data terkirim segera,
            tanpa menunggu sinkronisasi manual berikutnya.
          </p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(on) => toggle(on)}
          aria-labelledby="live-sync-label"
        />
      </div>

      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        Status: {STATUS_LABEL[live.connection]}
      </p>

      {live.message ? <p className="text-sm text-muted-foreground">{live.message}</p> : null}

      {configured ? null : (
        <p className="text-sm text-muted-foreground">
          Sinkronisasi langsung baru berjalan setelah alamat server dan token tersimpan di atas.
        </p>
      )}

      <TextError>{error?.message ?? null}</TextError>
      <p className="text-xs text-muted-foreground">
        Sinkronisasi langsung memakai server dan token yang sama dengan panel di atas. Selama
        berjalan, panel ini menunjukkan status koneksinya.
      </p>
    </div>
  );
}
