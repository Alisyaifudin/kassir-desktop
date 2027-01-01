import { CreditCard, Plus } from "lucide-react";
import { TextError } from "~/components/TextError";
import { Skeleton } from "~/components/ui/skeleton";
import { Badge } from "~/components/ui/badge";
import { service } from "~/services";
import { DEFAULTABLE_KINDS, METHOD_NAMES } from "~/lib/constants";
import { pageData } from "./data";
import { Item } from "./z-Item";
import { NewBtn } from "./z-NewBtn";
import { TabLink } from "./z-TabLink";
import { useMethod } from "./use-method";
import { namedMethodsOf } from "./util-method";

/**
 * The head, the kind tabs and the add button are static; the rows are the only
 * thing that waits, and the tab you are on is a URL value, not data.
 */
export default function Page() {
  const [kind] = useMethod();

  return (
    <pageData.Provider sources={{ catalog: service.method.get.catalogChanges }}>
      <main className="flex flex-1 flex-col overflow-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <CreditCard className="size-6" />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-2xl font-bold text-foreground">Metode Pembayaran</h1>
                <p className="text-base text-muted-foreground">
                  Kelola nama internal dan nama publik tiap metode pembayaran.
                </p>
              </div>
            </div>
            <NewBtn />
          </header>

          <TabLink />
          <List kind={kind} />
        </div>
      </main>
    </pageData.Provider>
  );
}

function List({ kind }: { kind: (typeof DEFAULTABLE_KINDS)[number] }) {
  return (
    <pageData.Gate
      keys={["catalog"]}
      delay={0}
      pulse={<LoadingList />}
      error={(error) => (
        <TextError>{`Metode pembayaran bermasalah: ${error.message}`}</TextError>
      )}
    >
      {({ catalog }) => {
        const methods = namedMethodsOf(catalog.methods, kind);
        return (
          <section className="flex flex-col gap-3" aria-label={`Metode ${METHOD_NAMES[kind]}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold text-foreground">{METHOD_NAMES[kind]}</h2>
                <Badge variant="secondary">{methods.length}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Nama internal dipakai di aplikasi kasir, nama publik untuk pelanggan.
              </p>
            </div>
            {methods.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-muted/20 px-6 py-10 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Plus className="size-5" />
                </span>
                <p className="text-base font-medium text-foreground">
                  Belum ada metode {METHOD_NAMES[kind]}
                </p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Tambahkan metode agar bisa dipilih saat pembayaran.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {methods.map((method) => (
                  <Item key={method.id} method={method} defVal={catalog.defaults[kind]} />
                ))}
              </ul>
            )}
          </section>
        );
      }}
    </pageData.Gate>
  );
}

function LoadingList() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat metode">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-8 w-36 rounded-lg" />
        <Skeleton className="h-5 w-64 rounded" />
      </div>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-8 w-32 rounded-lg" />
            <Skeleton className="h-9 w-24 rounded-lg" />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Skeleton className="h-9 w-full rounded-md" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
