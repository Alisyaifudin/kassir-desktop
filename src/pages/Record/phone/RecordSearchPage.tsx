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
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import type { ListingHistoryPage } from "~/services/record";
import { useLocation, useNavigate, useSearchParams } from "~/services/route/react";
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
      <div className="shrink-0 border-b border-border bg-background">
        <div className="flex flex-col gap-1 border-b border-border px-3 py-2">
          <span className="text-[10px] leading-none font-medium text-muted-foreground">
            Rentang
          </span>
          <PhoneDateRange
            range={range}
            setRange={setRange}
            className="min-h-11 rounded-none border border-border bg-background px-3 py-2 text-sm font-normal"
          />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-1 border-b border-border px-3 py-2">
          <label
            htmlFor="phone-search-query"
            className="text-[10px] leading-none font-medium text-muted-foreground"
          >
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
              className="h-11 min-h-11 w-full min-w-0 rounded-none border border-border pl-10 pr-11 text-sm"
            />
            {text !== "" ? (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={clear}
                className="absolute right-0 flex size-11 items-center justify-center text-muted-foreground"
              >
                <X className="size-5" />
              </button>
            ) : null}
          </div>
        </form>

        <div className="grid grid-cols-2 divide-x divide-border">
          {(["incoming", "outcoming"] as const).map((next) => (
            <Button
              key={next}
              type="button"
              variant="ghost"
              aria-pressed={mode === next}
              onClick={() => setMode(next)}
              className={cn(
                "h-11 min-h-11 rounded-none px-2 text-xs font-semibold shadow-none hover:bg-transparent",
                mode === next
                  ? "bg-foreground text-background hover:bg-foreground/90"
                  : "bg-background text-muted-foreground hover:text-foreground",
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
            className="mx-3 my-3 rounded-none border-border"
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
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "record-search-results"));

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
          <Button type="button" variant="outline" className="min-h-11 rounded-none border border-border" onClick={onReset}>
            Hapus filter
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-3 py-2">
        <p role="status" className="text-xs text-muted-foreground">
          Menampilkan {page.entries.length} dari {page.total} hasil
        </p>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <ul className="flex flex-col gap-1">
          {page.entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-label={`${formatDate(entry.paidAt)} ${entry.name}`}
                onClick={() => navigate(`/records/${entry.recordId}`, { behavior: "push" })}
                className="flex min-h-14 w-full min-w-0 flex-col gap-1 rounded-none border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex min-w-0 items-start justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-medium">{entry.name}</span>
                  <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                    Rp{entry.price.toLocaleString("id-ID")}
                  </span>
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="rounded-none bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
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
          <div className="mt-2 flex flex-col items-center gap-2 px-3 pb-3">
            <p className="text-[11px] text-muted-foreground">
              Menampilkan {page.entries.length} / {page.total}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-10 min-h-10 w-full rounded-none border border-border text-xs"
              aria-label="Muat hasil berikutnya"
              onClick={onMore}
            >
              Muat lebih banyak
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SearchLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat hasil pencarian" className="px-3 py-2">
      <Skeleton className="h-4 w-40 rounded-none" />
      <div className="mt-2 flex flex-col gap-1">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="rounded-none border border-border bg-card p-2.5">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-32 rounded-none" />
              <Skeleton className="h-4 w-20 rounded-none" />
            </div>
            <Skeleton className="mt-2 h-3 w-44 rounded-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
