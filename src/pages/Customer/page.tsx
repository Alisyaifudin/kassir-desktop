import { Users, UserPlus } from "lucide-react";
import { TextError } from "~/components/TextError";
import { Skeleton } from "~/components/ui/skeleton";
import { Badge } from "~/components/ui/badge";
import { service } from "~/services";
import { pageData } from "./data";
import { Item } from "./z-Item";
import { NewCustomer } from "./z-NewCustomer";
import { SKELETON_ROW } from "./util-customer";

/**
 * The title, the description and the add button are static; only the rows wait.
 * A failed read replaces the rows with a line, not the page.
 */
export default function Page() {
  return (
    <pageData.Provider sources={{ customers: service.customer.get.changes }}>
      <main className="flex flex-1 flex-col overflow-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Users className="size-6" />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-2xl font-bold text-foreground">Daftar Pelanggan</h1>
                <p className="text-base text-muted-foreground">
                  Kelola informasi pelanggan dan kontak
                </p>
              </div>
            </div>
            <NewCustomer />
          </header>

          <Customers />
        </div>
      </main>
    </pageData.Provider>
  );
}

function Customers() {
  return (
    <pageData.Gate
      keys={["customers"]}
      pulse={<LoadingList />}
      error={(error) => <TextError>{`Daftar pelanggan bermasalah: ${error.message}`}</TextError>}
    >
      {({ customers }) => (
        <section className="flex flex-col gap-3" aria-label="Daftar pelanggan">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-foreground">Pelanggan</h2>
            <Badge variant="secondary">{customers.length}</Badge>
          </div>
          {customers.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-muted/20 px-6 py-10 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UserPlus className="size-5" />
              </span>
              <p className="text-base font-medium text-foreground">Belum ada pelanggan</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Tambahkan pelanggan agar transaksi kredit dan riwayatnya tercatat.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {customers.map((customer) => (
                <Item key={customer.id} customer={customer} />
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
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat pelanggan">
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-36 rounded-lg" />
        <Skeleton className="h-5 w-8 rounded-full" />
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="py-4 first:pt-0 last:pb-0">
          <div className={SKELETON_ROW}>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Skeleton className="h-4 w-16 rounded" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Skeleton className="h-4 w-20 rounded" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
