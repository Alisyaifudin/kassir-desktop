import { useEffect, useRef, useState } from "react";
import { Package, Pencil, Search as SearchIcon, X } from "lucide-react";
import { useDebouncedCallback } from "use-debounce";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { useUser } from "~/hooks/use-user";
import { SEARCH_DELAY } from "~/lib/constants";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneFabLink } from "~/phone/ui/PhoneFab";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { Link, useLocation } from "~/services/route/react";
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
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "extras-list"));

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border bg-background px-4 pb-3 pt-3">
        <PhoneSearch query={query} setQuery={setQuery} />
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-20">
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
            <Rows all={extras} query={query} />
          )}
        </pageData.Gate>
      </div>
      {role === "admin" ? (
        <PhoneFabLink to="/extras/new" label="Tambah biaya lainnya" />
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

function Rows({ all, query }: { all: Extra[]; query: string }) {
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
          <span className="shrink-0">{all.length} preset</span>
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
            className="relative flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-3"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1 pr-10">
              <span className="line-clamp-2 break-words text-sm font-medium">
                {extra.name}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-none bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                  {KIND_LABEL[extra.kind]}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {extraImpactLabel(extra)}
                </span>
              </div>
              <span className="text-sm font-semibold tabular-nums">
                {extraValueText(extra)}
              </span>
            </div>
            <Link
              to={`/extras/${extra.id}`}
              behavior="push"
              aria-label={`Ubah ${extra.name}`}
              title="Ubah"
              className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-none bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Pencil className="size-5" />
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
      <Skeleton className="h-4 w-40 rounded-none" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-2/3 rounded-none" />
              <Skeleton className="h-4 w-28 rounded-none" />
            </div>
            <Skeleton className="h-4 w-16 rounded-none" />
            <Skeleton className="size-11 rounded-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
