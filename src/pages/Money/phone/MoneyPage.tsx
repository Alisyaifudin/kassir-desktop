import { useMemo, useState } from "react";
import { ChevronRight, Clock, Plus, Wallet } from "lucide-react";
import Redirect from "~/components/Redirect";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { useUser } from "~/hooks/use-user";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { service } from "~/services";
import type { PocketSummary } from "~/services/money";
import { Link } from "~/services/route/react";
import { pageData } from "../data";
import { useNewPocket } from "../use-new";

function formatCurrency(value: number): string {
  const amount = Math.abs(value).toLocaleString("id-ID");
  return value < 0 ? `-Rp${amount}` : `Rp${amount}`;
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return "Baru saja";
  if (minutes < 60) return `${minutes} menit yang lalu`;
  if (hours < 24) return `${hours} jam yang lalu`;
  return `${days} hari yang lalu`;
}

/** Phone Uang: summary, pocket cards and a pinned full-width add action. */
export function PhoneMoneyPage() {
  const role = useUser().role;
  if (role !== "admin") return <Redirect to="/" />;
  return (
    <pageData.Provider sources={{ pockets: service.money.pockets.get.changes }}>
      <Screen />
    </pageData.Provider>
  );
}

function Screen() {
  const refresh = pageData.useRefresh();
  const [addOpen, setAddOpen] = useState(false);

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <pageData.Gate
          keys={["pockets"]}
          pulse={<CardsLoading />}
          error={(error) => (
            <PhoneErrorState
              title="Uang bermasalah"
              description="Daftar kantong keuangan gagal dimuat."
              detail={error.message}
              onRetry={() => refresh("pockets")}
            />
          )}
        >
          {({ pockets }) => (
            <PocketList pockets={pockets} onAdd={() => setAddOpen(true)} />
          )}
        </pageData.Gate>
      </div>

      <div className="shrink-0 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Button
          type="button"
          className="min-h-12 w-full rounded-xl"
          onClick={() => setAddOpen(true)}
        >
          <Plus className="size-5" />
          Tambah kantong
        </Button>
      </div>

      {addOpen ? <AddPocketSheet onClose={() => setAddOpen(false)} /> : null}
    </main>
  );
}

function PocketList({
  pockets,
  onAdd,
}: {
  pockets: PocketSummary[];
  onAdd: () => void;
}) {
  const totals = useMemo(() => {
    let positive = 0;
    let negative = 0;
    let total = 0;
    let any = false;
    for (const summary of pockets) {
      const value = summary.latest?.value;
      if (value === undefined) continue;
      any = true;
      total += value;
      if (value >= 0) positive += value;
      else negative += Math.abs(value);
    }
    return { positive, negative, total, any };
  }, [pockets]);

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-2xl border bg-card p-3 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold">Ringkasan</h2>
        <div className="grid grid-cols-3 gap-2">
          <SummaryTile label="Simpanan" value={totals.any ? formatCurrency(totals.positive) : null} />
          <SummaryTile label="Utang" value={totals.any ? formatCurrency(totals.negative) : null} />
          <SummaryTile label="Selisih" value={totals.any ? formatCurrency(totals.total) : null} />
        </div>
      </section>

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Kantong</h2>
        <span className="text-xs text-muted-foreground">{pockets.length} kantong</span>
      </div>

      {pockets.length === 0 ? (
        <PhoneEmptyState
          icon={<Wallet className="size-6" />}
          title="Belum ada kantong"
          description="Buat kantong untuk memisahkan uang tunai, bank, atau dompet digital."
          action={
            <Button type="button" variant="outline" className="min-h-11" onClick={onAdd}>
              Tambah kantong
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {pockets.map(({ pocket, latest }) => (
            <li key={pocket.id}>
              <Link
                to={`/money/${pocket.id}`}
                behavior="push"
                className="flex min-h-16 min-w-0 items-center justify-between gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Wallet aria-hidden="true" className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate font-medium">{pocket.name}</span>
                    {latest === null ? (
                      <span className="text-xs text-muted-foreground">Masih kosong</span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">
                          Diperbarui {formatRelativeTime(latest.timestamp)}
                        </span>
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span
                    className={
                      latest !== null && latest.value < 0
                        ? "text-right font-semibold tabular-nums text-destructive"
                        : "text-right font-semibold tabular-nums"
                    }
                  >
                    {latest === null ? "—" : formatCurrency(latest.value)}
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="rounded-2xl border border-primary/20 bg-primary/5 p-3 text-sm">
        <p className="font-medium">Pisahkan uang toko dan pribadi</p>
        <p className="mt-1 text-muted-foreground">
          Buat kantong untuk tiap sumber uang agar saldo mudah dipantau.
        </p>
      </section>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border bg-background/60 p-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={
          value === null
            ? "text-sm text-muted-foreground"
            : "truncate text-sm font-semibold tabular-nums"
        }
      >
        {value ?? "Masih kosong"}
      </span>
    </div>
  );
}

function AddPocketSheet({ onClose }: { onClose: () => void }) {
  const { handleSubmit, loading, name, setName, error } = useNewPocket(onClose);

  return (
    <PhoneSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Tambah Kantong Keuangan Baru"
      description="Kantong baru untuk memisahkan uang tunai, bank, atau dompet digital."
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={loading}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="phone-new-pocket-form"
            className="min-h-11 flex-1"
            disabled={loading}
          >
            Tambah <Spinner when={loading} />
          </Button>
        </div>
      }
    >
      <form id="phone-new-pocket-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label htmlFor="phone-pocket-name" className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span>Nama</span>
          <Input
            id="phone-pocket-name"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            className="min-h-11 w-full rounded-xl"
          />
        </label>
        <TextError>{error}</TextError>
      </form>
    </PhoneSheet>
  );
}

function CardsLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat kantong" className="flex flex-col gap-3">
      <div className="rounded-2xl border bg-card p-3 shadow-sm">
        <Skeleton className="h-4 w-24" />
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      </div>
      <div className="flex justify-between">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-3 w-16" />
      </div>
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="rounded-2xl border bg-card p-3 shadow-sm">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
