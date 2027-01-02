import { ShieldCheck, UserRound, Users } from "lucide-react";
import { Link } from "~/services/route/react";
import { Button } from "~/components/ui/button";
import { TextError } from "~/components/TextError";
import { Skeleton } from "~/components/ui/skeleton";
import { Badge } from "~/components/ui/badge";
import { service } from "~/services";
import { pageData } from "./data";
import { Item } from "./z-Item";
import { NewCashier } from "./z-NewCashier";

const ROW = "grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_auto] md:items-end";

/** Static head and add button; the list is the only key. */
export default function Page() {
  return (
    <pageData.Provider sources={{ cashiers: service.cashier.get.changes }}>
      <main className="flex flex-1 flex-col overflow-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Users className="size-6" />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-2xl font-bold text-foreground">Daftar Kasir</h1>
                <p className="text-base text-muted-foreground">
                  Kelola akun kasir dan kebijakan akses
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline">
                <Link to="/setting/policies" behavior="push">
                  <ShieldCheck className="size-5" aria-hidden="true" />
                  Kelola kebijakan
                </Link>
              </Button>
              <NewCashier />
            </div>
          </header>

          <CashierList />
        </div>
      </main>
    </pageData.Provider>
  );
}

function CashierList() {
  return (
    <pageData.Gate
      keys={["cashiers"]}
      pulse={<LoadingList />}
      error={(error) => <TextError>{`Daftar kasir bermasalah: ${error.message}`}</TextError>}
    >
      {({ cashiers }) => (
        <section className="flex flex-col gap-3" aria-label="Daftar kasir">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-foreground">Kasir</h2>
            <Badge variant="secondary">{cashiers.length}</Badge>
          </div>
          {cashiers.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-muted/20 px-6 py-10 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UserRound className="size-5" />
              </span>
              <p className="text-base font-medium text-foreground">Belum ada akun kasir</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Tambahkan kasir agar bisa dipilih saat login.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {cashiers.map((cashier) => (
                <Item key={cashier.id} cashier={cashier} />
              ))}
            </ul>
          )}
        </section>
      )}
    </pageData.Gate>
  );
}

function LoadingList() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat kasir">
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-28 rounded-lg" />
        <Skeleton className="h-5 w-8 rounded-full" />
      </div>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-3">
            <div className={ROW}>
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-16 rounded" />
                <Skeleton className="h-9 w-full rounded-md" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-14 rounded" />
                <Skeleton className="h-9 w-full rounded-md" />
              </div>
              <Skeleton className="h-9 w-20 rounded-md" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
