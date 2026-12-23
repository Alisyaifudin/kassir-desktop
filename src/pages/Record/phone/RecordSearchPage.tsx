import { useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { Search as SearchIcon, SearchX, SquareArrowOutUpRight, X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { MODE_NAMES, SEARCH_DELAY } from "~/lib/constants";
import { formatDate, formatTime } from "~/lib/date";
import { cn } from "~/lib/utils";
import { PhoneDateRange } from "~/phone/ui/PhoneDateRange";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import type { ListingHistoryPage } from "~/services/record";
import { useNavigate, useSearchParams } from "~/services/route/react";
import { useMode } from "../use-mode";
import { useQuery } from "../use-query";
import { pageData } from "../Search/data";
import { resultsSource } from "../Search/source";
import { useRange } from "../Search/use-range";

const PAGE = 100;

export function PhoneRecordSearchPage() {
  const [query, setQuery] = useQuery();
  const [mode, setMode] = useMode();
  const { endExclusive, range, setRange } = useRange();
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(query);

  useEffect(() => {
    setText(query);
  }, [query]);

  const debounced = useDebouncedCallback((value: string) => {
    setQuery(value);
  }, SEARCH_DELAY);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    debounced.cancel();
    setQuery(text);
    ref.current?.blur();
  }

  function clear() {
    debounced.cancel();
    setText("");
    setQuery("");
    ref.current?.focus();
  }

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="shrink-0 space-y-3 border-b bg-background px-4 pt-3 pb-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Rentang</span>
          <PhoneDateRange range={range} setRange={setRange} />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-1.5">
          <label htmlFor="phone-search-query" className="text-sm font-medium">
            Cari
          </label>
          <div className="relative flex min-w-0 items-center">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
            />
            <Input
              ref={ref}
              id="phone-search-query"
              type="search"
              value={text}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setText(value);
                debounced(value);
              }}
              placeholder="Cari nama barang..."
              className="min-h-11 w-full min-w-0 rounded-xl pl-10 pr-11"
            />
            {text !== "" ? (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={clear}
                className="absolute right-1 flex size-11 items-center justify-center rounded-full text-muted-foreground"
              >
                <X className="size-5" />
              </button>
            ) : null}
          </div>
        </form>

        <div className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/40 p-1">
          {(["incoming", "outcoming"] as const).map((next) => (
            <Button
              key={next}
              type="button"
              variant="ghost"
              aria-pressed={mode === next}
              onClick={() => setMode(next)}
              className={cn(
                "min-h-11 rounded-lg font-semibold shadow-none hover:bg-transparent",
                mode === next
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "text-muted-foreground",
              )}
            >
              {MODE_NAMES[next]}
            </Button>
          ))}
        </div>
      </div>

      <Results
        start={range[0]}
        end={range[1]}
        endExclusive={endExclusive}
        mode={mode}
        query={query}
      />
    </main>
  );
}

function Results({
  start,
  end,
  endExclusive,
  mode,
  query,
}: {
  start: number;
  end: number;
  endExclusive: number;
  mode: "incoming" | "outcoming";
  query: string;
}) {
  const [expanded, setExpanded] = useState<{ scope: string; limit: number }>({
    scope: `${start}|${end}|${mode}|${query}`,
    limit: PAGE,
  });
  const scope = `${start}|${end}|${mode}|${query}`;
  const limit = expanded.scope === scope ? expanded.limit : PAGE;

  const sources = useMemo(
    () => ({
      results: resultsSource({
        start,
        end: endExclusive,
        mode,
        query,
        limit,
      }),
    }),
    [start, endExclusive, mode, query, limit],
  );

  return (
    <pageData.Provider sources={sources} deps={[start, endExclusive, mode, query, limit]}>
      <ResultsBody
        mode={mode}
        query={query}
        start={start}
        end={end}
        onMore={() => setExpanded({ scope, limit: limit + PAGE })}
      />
    </pageData.Provider>
  );
}

function ResultsBody({
  mode,
  query,
  start,
  end,
  onMore,
}: {
  mode: "incoming" | "outcoming";
  query: string;
  start: number;
  end: number;
  onMore: () => void;
}) {
  const refresh = pageData.useRefresh();
  const [, setSearch] = useSearchParams();

  function reset() {
    setSearch(
      (old) => {
        const next = new URLSearchParams(old);
        next.delete("query");
        next.set("mode", "incoming");
        next.delete("start");
        next.delete("end");
        next.delete("selected");
        return next;
      },
      { replace: true },
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-hidden">
      <pageData.Gate
        keys={["results"]}
        pulse={<SearchLoading />}
        error={(error) => (
          <PhoneErrorState
            title="Pencarian bermasalah"
            description="Hasil pencarian gagal dimuat."
            detail={error.message}
            onRetry={() => refresh("results")}
          />
        )}
      >
        {({ results }) => (
          <SearchResults
            page={results}
            query={query}
            mode={mode}
            start={start}
            end={end}
            onMore={onMore}
            onReset={reset}
          />
        )}
      </pageData.Gate>
    </div>
  );
}

function SearchResults({
  page,
  query,
  mode,
  start,
  end,
  onMore,
  onReset,
}: {
  page: ListingHistoryPage;
  query: string;
  mode: "incoming" | "outcoming";
  start: number;
  end: number;
  onMore: () => void;
  onReset: () => void;
}) {
  const navigate = useNavigate();

  if (query.trim() === "") {
    return (
      <PhoneEmptyState
        icon={<SearchIcon className="size-6" />}
        title="Mulai pencarian"
        description="Ketik nama barang untuk mencari riwayat transaksi pada rentang dan arah yang dipilih."
      />
    );
  }

  const short = (time: number) => formatDate(time, "short").replaceAll("-", "/");

  if (page.total === 0) {
    return (
      <PhoneEmptyState
        icon={<SearchX className="size-6" />}
        title="Tidak ada transaksi yang cocok"
        description={`Filter: “${query.trim()}” · ${MODE_NAMES[mode]} · ${short(start)} – ${short(end)}`}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={onReset}>
            Hapus filter
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-4 pt-2.5">
        <p role="status" className="text-sm text-muted-foreground">
          Menampilkan {page.entries.length} dari {page.total} hasil
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2.5">
        <ul className="flex flex-col gap-2">
          {page.entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-label={`${formatDate(entry.paidAt)} ${entry.name}`}
                onClick={() => navigate(`/records/${entry.recordId}`, { behavior: "push" })}
                className="flex min-h-14 w-full min-w-0 flex-col gap-1 rounded-2xl border bg-card px-3 py-2.5 text-left shadow-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex min-w-0 items-start justify-between gap-2">
                  <span className="min-w-0 break-words font-medium">{entry.name}</span>
                  <span className="shrink-0 text-right font-semibold tabular-nums">
                    Rp{entry.price.toLocaleString("id-ID")}
                  </span>
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                    {MODE_NAMES[entry.mode]}
                  </span>
                  <span className="tabular-nums">{short(entry.paidAt)}</span>
                  <span className="tabular-nums">{formatTime(entry.paidAt)}</span>
                  <span className="tabular-nums">Qty {entry.qty}</span>
                  <SquareArrowOutUpRight className="ml-auto size-4" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {page.entries.length < page.total ? (
          <div className="mt-3 flex flex-col items-center gap-2">
            <p className="text-xs text-muted-foreground">
              Menampilkan {page.entries.length} / {page.total}
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              aria-label="Muat hasil berikutnya"
              onClick={onMore}
            >
              Lebih banyak
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SearchLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat hasil pencarian" className="px-4 py-3">
      <Skeleton className="h-4 w-40" />
      <div className="mt-3 flex flex-col gap-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="rounded-2xl border bg-card p-3 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="mt-2 h-3 w-44" />
          </div>
        ))}
      </div>
    </div>
  );
}
