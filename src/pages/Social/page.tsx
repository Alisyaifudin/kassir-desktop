import { Contact, Share2 } from "lucide-react";
import { TextError } from "~/components/TextError";
import { Skeleton } from "~/components/ui/skeleton";
import { Badge } from "~/components/ui/badge";
import { service } from "~/services";
import { pageData } from "./data";
import { Item } from "./z-Item";
import { NewItem } from "./z-NewItem";

const ROW = "grid gap-3 md:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.4fr)_auto] md:items-end";

/** Head, column labels and the add button are static; the rows are the key. */
export default function Page() {
  return (
    <pageData.Provider sources={{ socials: service.social.get.changes }}>
      <main className="flex flex-1 flex-col overflow-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Share2 className="size-6" />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="text-2xl font-bold text-foreground">Kontak Media Sosial</h1>
                <p className="text-base text-muted-foreground">
                  Kelola kontak yang muncul di struk transaksi
                </p>
              </div>
            </div>
            <NewItem />
          </header>

          <Socials />
        </div>
      </main>
    </pageData.Provider>
  );
}

function Socials() {
  return (
    <pageData.Gate
      keys={["socials"]}
      pulse={<LoadingList />}
      error={(error) => <TextError>{`Kontak bermasalah: ${error.message}`}</TextError>}
    >
      {({ socials }) => (
        <section className="flex flex-col gap-3" aria-label="Daftar kontak media sosial">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-foreground">Kontak</h2>
            <Badge variant="secondary">{socials.length}</Badge>
          </div>
          {socials.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-muted/20 px-6 py-10 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Contact className="size-5" />
              </span>
              <p className="text-base font-medium text-foreground">
                Belum ada kontak media sosial
              </p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Tambahkan kontak yang akan muncul di struk transaksi.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {socials.map((social) => (
                <Item key={social.id} id={social.id} name={social.name} value={social.value} />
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
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat kontak">
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-28 rounded-lg" />
        <Skeleton className="h-5 w-8 rounded-full" />
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className={`${ROW} py-4 first:pt-0 last:pb-0`}>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <Skeleton className="h-9 w-9 rounded-full" />
        </div>
      ))}
    </div>
  );
}
