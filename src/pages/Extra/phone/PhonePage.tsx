import { useEffect, useRef, useState } from "react";
import { Package, Pencil, Plus, Search as SearchIcon, X } from "lucide-react";
import { useDebouncedCallback } from "use-debounce";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { useUser } from "~/hooks/use-user";
import { SEARCH_DELAY } from "~/lib/constants";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { Link } from "~/services/route/react";
import { service } from "~/services";
import type { Extra } from "~/services/extra";
import { pageData } from "../data";
import { useQuery } from "../use-query";
import { useFilterExtras } from "../use-filter-extras";
import { KIND_LABEL } from "../util-extra-options";
import { extraImpactLabel, extraValueText } from "./PhoneExtraForm";

export function PhoneExtrasPage() {
  return (
    <pageData.Provider sources={{ extras: service.extra.get.changes }}>
      <Body />
    </pageData.Provider>
  );
}

function Body() {
  const [query, setQuery] = useQuery();
  const role = useUser().role;

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 border-b bg-background px-4 pb-3 pt-3">
        <PhoneSearch query={query} setQuery={setQuery} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <pageData.Gate
          keys={["extras"]}
          pulse={<Loading />}
          error={(error) => (
            <PhoneErrorState
              title="Biaya lainnya gagal dimuat"
              description="Daftar preset belum bisa dibaca. Coba lagi sebentar."
              detail={error.message}
            />
          )}
        >
          {({ extras }) => (
            <Rows all={extras} query={query} setQuery={setQuery} />
          )}
        </pageData.Gate>
      </div>
      {role === "admin" ? (
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <Button asChild className="h-11 w-full">
            <Link to="/extras/new" behavior="push">
              <Plus className="size-5" />
              Tambah Biaya Lainnya
            </Link>
          </Button>
        </div>
      ) : null}
    </main>
  );
}

function PhoneSearch({
  query,
  setQuery,
}: {
  query: string;
  setQuery: (value: string) => void;
}) {
  const [text, setText] = useState(query);
  const handled = useRef(query);
  const push = useDebouncedCallback((next: string) => {
    handled.current = next;
    setQuery(next);
  }, SEARCH_DELAY);

  useEffect(() => {
    if (query === handled.current) return;
    push.cancel();
    handled.current = query;
    setText(query);
  }, [query, push]);

  function clear() {
    push.cancel();
    handled.current = "";
    setText("");
    setQuery("");
  }

  return (
    <div className="relative flex min-w-0 items-center">
      <SearchIcon
        className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        value={text}
        placeholder="Cari biaya..."
        aria-label="Cari biaya"
        className="h-11 w-full min-w-0 pl-10 pr-12 text-base"
        onChange={(event) => {
          const next = event.currentTarget.value;
          setText(next);
          push(next);
        }}
      />
      {text !== "" ? (
        <button
          type="button"
          aria-label="Hapus pencarian"
          onClick={clear}
          className="absolute right-0 flex size-11 items-center justify-center rounded-full text-muted-foreground active:bg-accent"
        >
          <X className="size-5" />
        </button>
      ) : null}
    </div>
  );
}

function Rows({
  all,
  query,
  setQuery,
}: {
  all: Extra[];
  query: string;
  setQuery: (value: string) => void;
}) {
  const extras = useFilterExtras(all);
  const filtered = query.trim() !== "";

  if (extras.length === 0) {
    return (
      <PhoneEmptyState
        icon={<Package className="size-6" />}
        title={filtered ? "Tidak ada biaya yang cocok" : "Belum ada biaya lainnya"}
        description={
          filtered
            ? `Tidak ada preset untuk “${query.trim()}”.`
            : "Tambahkan biaya di luar harga barang seperti ongkir atau kemasan."
        }
        action={
          filtered ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 min-h-11"
              onClick={() => setQuery("")}
            >
              Reset pencarian
            </Button>
          ) : (
            <Button asChild variant="outline" className="mt-2 min-h-11">
              <Link to="/extras/new" behavior="push">
                Tambah biaya lainnya
              </Link>
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      {filtered ? (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">
            {extras.length} hasil untuk “{query.trim()}”
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 px-3 text-sm"
            onClick={() => setQuery("")}
          >
            Reset
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">{all.length} preset</span>
          <span className="shrink-0">Urut: Nama</span>
        </div>
      )}

      <ul className="flex flex-col gap-2.5" aria-label="Daftar biaya lainnya">
        {extras.map((extra) => (
          <li
            key={extra.id}
            className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3"
          >
            <Link
              to={`/extras/${extra.id}`}
              behavior="push"
              aria-label={`Ubah ${extra.name}`}
              className="flex min-w-0 flex-1 items-center gap-2"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="line-clamp-2 break-words text-sm font-medium">
                  {extra.name}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {KIND_LABEL[extra.kind]}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {extraImpactLabel(extra)}
                  </span>
                </div>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {extraValueText(extra)}
              </span>
            </Link>
            <Link
              to={`/extras/${extra.id}`}
              behavior="push"
              aria-label={`Ubah ${extra.name}`}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Pencil className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat biaya lainnya">
      <Skeleton className="h-4 w-40 rounded" />
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 rounded-2xl border bg-card p-3">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-2/3 rounded" />
              <Skeleton className="h-4 w-28 rounded-full" />
            </div>
            <Skeleton className="h-4 w-16 rounded" />
            <Skeleton className="size-11 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
