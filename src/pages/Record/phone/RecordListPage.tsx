import { useEffect, useMemo, useState } from "react";
import { Stream } from "effect";
import { useDebouncedCallback } from "use-debounce";
import {
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  Banknote,
  ChevronLeft,
  ChevronRight as RowChevron,
  CreditCard,
  FolderSearch,
  QrCode,
  ReceiptText,
  Search as SearchIcon,
  Send,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useDelayedFlag } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { useSelected } from "~/hooks/use-selected";
import { useTime } from "~/hooks/use-time";
import { METHOD_NAMES, MODE_NAMES, SEARCH_DELAY, type MethodKind } from "~/lib/constants";
import { formatDate, formatTime, hourOf } from "~/lib/date";
import { capitalize, cn } from "~/lib/utils";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { useLocation, useNavigate } from "~/services/route/react";
import type { Method } from "~/services/method";
import type { Record as RecordModel, RecordLineName } from "~/services/record";
import { pageData, recordsSource } from "../data";
import {
  matchesMethod,
  recordPaymentLines,
  type KindState,
  type MethodGroup,
  type MethodSelection,
} from "../method-filter";
import { useMethodFilter } from "../use-method";
import { useMode } from "../use-mode";
import { useOrder, type Order } from "../use-order";
import { useQuery } from "../use-query";
import { useRecordSearch } from "../use-search";
import { recordsTotal } from "../z-Record/total";
import { PhoneRecordItemPage } from "./RecordItemPage";
import { PhoneViewTab } from "./z-ViewTab";
import { useViewMode } from "../use-view";
import { PhoneClassifyBar } from "../Classification/PhoneBar";
import { PhoneClassifyOverlay } from "../Classification/PhoneOverlay";
import { useHour } from "../Classification/use-hour";
import {
  attentionOf,
  classificationSources,
  pageData as classificationPageData,
} from "../Classification/data";

const KIND_ICON: Record<MethodKind, typeof Banknote> = {
  cash: Banknote,
  transfer: Send,
  debit: CreditCard,
  qris: QrCode,
};

/**
 * Phone Riwayat: the day's records as cards, with the selected record opened
 * as a full-screen layer over the list so the scroll position survives a trip
 * into a record and back.
 */
const EMPTY_CLASSIFICATION_SOURCES = {
  day: Stream.empty,
  progress: Stream.empty,
  categories: Stream.empty,
};

export function PhoneRecordListPage() {
  const [day] = useTime();
  const { view } = useViewMode();
  const classify = view === "classify";

  const sources = useMemo(
    () => ({ records: recordsSource(day.start, day.end) }),
    [day.start, day.end],
  );
  const classifySources = useMemo(
    () =>
      classify
        ? classificationSources({ start: day.start, end: day.end })
        : EMPTY_CLASSIFICATION_SOURCES,
    [classify, day.start, day.end],
  );

  return (
    <pageData.Provider sources={sources} deps={[day.start, day.end]}>
      <classificationPageData.Provider
        sources={classifySources}
        deps={[day.start, day.end, classify]}
      >
        <Screen time={day.time} classify={classify} />
      </classificationPageData.Provider>
    </pageData.Provider>
  );
}

function Screen({ time, classify }: { time: number; classify: boolean }) {
  const [selected, setSelected] = useSelected();
  const [hour] = useHour();
  const dayRes = classificationPageData.use("day");
  const attention = useMemo(
    () => (classify && dayRes.type === "success" ? attentionOf(dayRes.data.records) : undefined),
    [classify, dayRes],
  );
  const [visibleIds, setVisibleIds] = useState<string[] | null>(null);

  useEffect(() => {
    setVisibleIds(null);
  }, [classify, time]);

  const [mode, setMode] = useMode();
  const [query, setQuery] = useQuery();
  const [{ order, sort }, setOrder] = useOrder();
  const filter = useMethodFilter();
  const refresh = pageData.useRefresh();
  const navigate = useNavigate();
  const busy = useDelayedFlag(pageData.useStatus("records") === "refreshing");

  const [queryInput, setQueryInput] = useState(query);
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    setQueryInput(query);
  }, [query]);

  const debounced = useDebouncedCallback((value: string) => {
    setQuery(value);
  }, SEARCH_DELAY);

  function clearSearch() {
    debounced.cancel();
    setQueryInput("");
    setQuery("");
  }

  function sortBy(next: "time" | "total") {
    if (order === next) {
      setOrder(next, sort === "asc" ? "desc" : "asc");
    } else {
      setOrder(next, sort);
    }
  }

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div
        aria-hidden={selected !== null ? true : undefined}
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          selected !== null && "invisible",
        )}
      >
        <fieldset
          disabled={busy}
          className="m-0 min-w-0 shrink-0 border-0 bg-background"
        >
          <div className="grid grid-cols-2 divide-x divide-border border-b border-border">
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

          <PhoneViewTab />

          <div className="flex min-w-0 items-stretch border-b border-border bg-background">
            <div className="relative flex min-w-0 flex-1 items-center">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
              />
              <Input
                type="search"
                value={queryInput}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setQueryInput(value);
                  debounced(value);
                }}
                placeholder="Cari barang atau tambahan..."
                aria-label="Cari transaksi"
                className="h-11 min-h-11 w-full min-w-0 rounded-none border-0 border-border bg-transparent pl-10 pr-11 shadow-none focus-visible:ring-0"
              />
              {queryInput !== "" ? (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={clearSearch}
                  className="absolute right-0 flex size-11 items-center justify-center text-muted-foreground"
                >
                  <X className="size-5" />
                </button>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Pencarian komprehensif"
              title="Pencarian komprehensif"
              className="size-11 shrink-0 rounded-none border-l border-border bg-background p-0 hover:bg-accent"
              onClick={() => navigate("/records/search", { behavior: "push" })}
            >
              <FolderSearch className="size-5" />
            </Button>
          </div>

          <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border px-2 py-1.5">
            <div className="flex min-w-0 items-center gap-1">
              <Button
                type="button"
                variant={filter.activeCount > 0 ? "default" : "outline"}
                className={cn(
                  "h-10 min-h-10 shrink-0 gap-1 rounded-none border border-border px-2 text-xs",
                  filter.activeCount > 0 && "bg-foreground text-background hover:bg-foreground/90",
                )}
                onClick={() => setFilterOpen(true)}
              >
                <SlidersHorizontal className="size-4" />
                Filter
                {filter.activeCount > 0 ? (
                  <span className="rounded-none bg-background/25 px-1 text-[10px] tabular-nums">
                    {filter.activeCount}
                  </span>
                ) : null}
              </Button>
              {filter.activeCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Hapus filter"
                  className="size-10 shrink-0 rounded-none p-0"
                  onClick={filter.clear}
                >
                  <X className="size-5" />
                </Button>
              ) : null}
            </div>
            <div role="row" className="flex shrink-0 items-center gap-1" aria-label="Urutkan transaksi">
              {(["time", "total"] as const).map((next) => {
                const active = order === next;
                const label = next === "time" ? "Waktu" : "Total";
                const direction = active ? (sort === "asc" ? ", naik" : ", turun") : "";
                return (
                  <div
                    key={next}
                    role="columnheader"
                    aria-sort={
                      active ? (sort === "asc" ? "ascending" : "descending") : "none"
                    }
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      aria-pressed={active}
                      aria-label={`Urutkan menurut ${label}${direction}`}
                      className={cn(
                        "h-10 min-h-10 gap-1 rounded-none border border-border px-2 text-xs",
                        active && "bg-foreground text-background hover:bg-foreground/90",
                      )}
                      onClick={() => sortBy(next)}
                    >
                      {label}
                      {active ? (
                        sort === "desc" ? (
                          <ArrowDownWideNarrow aria-hidden="true" className="size-4" />
                        ) : (
                          <ArrowDownNarrowWide aria-hidden="true" className="size-4" />
                        )
                      ) : null}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex min-w-0 items-stretch border-b border-border bg-background">
            <DayStep />
          </div>
          {classify ? <PhoneClassifyBar time={time} /> : null}
        </fieldset>

        <div
          aria-busy={busy}
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            busy && "pointer-events-none opacity-50",
          )}
        >
          <pageData.Gate
            keys={["records"]}
            pulse={<PhoneRecordsLoading />}
            error={(error) => (
              <PhoneErrorState
                title="Riwayat bermasalah"
                description="Daftar transaksi hari ini gagal dimuat."
                detail={error.message}
                onRetry={() => refresh("records")}
              />
            )}
          >
            {({ records }) => (
              <PhoneRecordsBody
                records={records.records}
                lineNames={records.lineNames}
                mode={mode}
                selection={filter.selection}
                order={order}
                sort={sort}
                selected={selected}
                onSelect={setSelected}
                query={query}
                onReset={() => {
                  clearSearch();
                  filter.clear();
                }}
                attention={attention}
                hour={classify ? hour : null}
                onVisibleIds={classify ? setVisibleIds : undefined}
              />
            )}
          </pageData.Gate>
        </div>
      </div>

      {selected !== null ? (
        <div className="absolute inset-0 z-30 flex min-h-0 flex-col overflow-hidden bg-background">
          {classify ? (
            <PhoneClassifyOverlay
              selected={selected}
              visibleIds={visibleIds}
              onBack={() => setSelected(null)}
            />
          ) : (
            <PhoneRecordItemPage recordId={selected} onBack={() => setSelected(null)} />
          )}
        </div>
      ) : null}

      <PhoneFilterSheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        filter={filter}
      />
    </main>
  );
}

function DayStep() {
  const [{ time, yesterday, tomorrow }, setTime] = useTime();
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Hari sebelumnya"
        className="size-11 shrink-0 rounded-none p-0"
        onClick={() => setTime(yesterday)}
      >
        <ChevronLeft className="size-5" />
      </Button>
      <PhoneCalendar
        time={time}
        setTime={(next) => setTime(next)}
        className="min-h-11 min-w-0 flex-1 justify-between rounded-none border-0 bg-transparent px-2 text-xs shadow-none hover:bg-muted/50"
      >
        <span className="min-w-0 truncate text-center font-medium">
          {formatDate(time, "long")}
        </span>
      </PhoneCalendar>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Hari berikutnya"
        className="size-11 shrink-0 rounded-none p-0"
        onClick={() => setTime(tomorrow)}
      >
        <RowChevron className="size-5" />
      </Button>
    </>
  );
}

function PhoneRecordsBody({
  records,
  lineNames,
  mode,
  selection,
  order,
  sort,
  selected,
  onSelect,
  query,
  onReset,
  attention,
  hour = null,
  onVisibleIds,
}: {
  records: RecordModel[];
  lineNames: RecordLineName[];
  mode: "incoming" | "outcoming";
  selection: MethodSelection;
  order: Order;
  sort: "asc" | "desc";
  selected: string | null;
  onSelect: (id: string) => void;
  query: string;
  onReset: () => void;
  attention?: ReadonlyMap<string, { unclassified: number; stale: number }>;
  hour?: number | null;
  onVisibleIds?: (ids: string[]) => void;
}) {
  const { pathname: recPathname, search: recSearch } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(recPathname, recSearch, "records-list"));
  const matched = useRecordSearch(records, lineNames, query);
  const filtered = useMemo(
    () =>
      matched.filter(
        (record) =>
          record.mode === mode &&
          matchesMethod(record, selection) &&
          (hour === null || hourOf(record.date) === hour),
      ),
    [matched, mode, selection, hour],
  );
  const sorted = useMemo(() => {
    if (order === "score") return filtered;
    const sign = sort === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) =>
      order === "time" ? sign * (a.date - b.date) : sign * (a.grandTotal - b.grandTotal),
    );
  }, [filtered, order, sort]);
  useEffect(() => {
    onVisibleIds?.(sorted.map((record) => record.id));
  }, [sorted, onVisibleIds]);
  const linesById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof recordPaymentLines>>();
    for (const record of filtered) map.set(record.id, recordPaymentLines(record, selection));
    return map;
  }, [filtered, selection]);
  const total = useMemo(() => recordsTotal(filtered, selection), [filtered, selection]);
  const methodTotals = useMemo(() => {
    const totals = new Map<string, { label: string; amount: number }>();
    for (const record of filtered) {
      for (const line of linesById.get(record.id) ?? []) {
        const current = totals.get(line.key);
        if (current === undefined) {
          totals.set(line.key, { label: line.label, amount: line.contribution });
        } else {
          current.amount += line.contribution;
        }
      }
    }
    return [...totals.values()];
  }, [filtered, linesById]);

  const hasFilter = query.trim() !== "" || selection.kinds.length > 0 || selection.methods.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
          <span role="status" className="tabular-nums">
            {sorted.length} transaksi
          </span>
          {sorted.length > 0 ? (
            <span className="tabular-nums">
              1–{sorted.length}
            </span>
          ) : null}
        </div>

        {sorted.length === 0 ? (
          <PhoneEmptyState
            icon={<ReceiptText className="size-6" />}
            title="Belum ada transaksi"
            description={
              hasFilter
                ? "Tidak ada transaksi yang cocok pada hari dan filter ini."
                : "Transaksi pada hari ini akan muncul di sini."
            }
            action={
              hasFilter ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={onReset}>
                  Hapus filter
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="flex flex-col gap-1">
            {sorted.map((record) => {
              const lines = linesById.get(record.id) ?? [];
              const isSelected = selected === record.id;
              const subtitle =
                record.note.trim() || record.customer.name.trim() || MODE_NAMES[record.mode];
              return (
                <li key={record.id}>
                  <button
                    type="button"
                    data-record=""
                    aria-pressed={isSelected}
                    onClick={() => onSelect(record.id)}
                    className={cn(
                      "flex min-h-16 w-full min-w-0 flex-col gap-1.5 rounded-none border border-border bg-card p-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      isSelected && "border-primary bg-primary/5",
                      record.isCredit && "border-destructive/50",
                    )}
                  >
                    <span className="flex min-w-0 items-start justify-between gap-3">
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="truncate font-semibold">
                            {capitalize(record.cashier)}
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {formatTime(record.date)}
                          </span>
                          {(() => {
                            const state = attention?.get(record.id);
                            if (
                              state === undefined ||
                              (state.unclassified === 0 && state.stale === 0)
                            ) {
                              return null;
                            }
                            const label =
                              state.stale > 0
                                ? `${state.stale} baris berubah setelah diklasifikasi`
                                : `${state.unclassified} baris belum diklasifikasi`;
                            return (
                              <span
                                aria-label={label}
                                title={label}
                                className="size-1.5 shrink-0 rounded-full bg-amber-600"
                              />
                            );
                          })()}
                          {record.isCredit ? (
                            <span className="shrink-0 rounded-none bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                              Kredit
                            </span>
                          ) : null}
                        </span>
                        <span className="min-w-0 truncate text-xs text-muted-foreground">
                          {subtitle}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="text-right font-semibold tabular-nums">
                          Rp{record.grandTotal.toLocaleString("id-ID")}
                        </span>
                        <RowChevron aria-hidden="true" className="size-5 text-muted-foreground" />
                      </span>
                    </span>
                    {lines.length > 0 ? (
                      <span className="flex flex-wrap gap-1">
                        {lines.map((line) => (
                          <span
                            key={line.key}
                            className="inline-flex items-center gap-1 rounded-none bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground"
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-1.5 rounded-full",
                                line.kind === "cash" ? "bg-emerald-500" : "bg-primary",
                              )}
                            />
                            {line.label}{" "}
                            <span className="font-medium text-foreground">
                              {line.contribution.toLocaleString("id-ID")}
                            </span>
                          </span>
                        ))}
                      </span>
                    ) : record.isCredit ? (
                      <span className="w-fit rounded-none bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive">
                        Belum dibayar
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {methodTotals.length > 0 ? (
          <section className="mt-1 rounded-none border border-border bg-card p-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold">Total per metode</h3>
              <span className="text-[10px] text-muted-foreground">
                {methodTotals.length} metode
              </span>
            </div>
            <dl className="flex flex-col divide-y divide-border">
              {methodTotals.map((method) => (
                <div
                  key={method.label}
                  className="flex items-center justify-between gap-3 py-1.5 text-xs"
                >
                  <dt className="min-w-0 truncate">{method.label}</dt>
                  <dd className="shrink-0 tabular-nums">
                    Rp{method.amount.toLocaleString("id-ID")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t-2 border-foreground bg-background px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="flex min-w-0 flex-col">
          <span className="text-[10px] leading-tight text-muted-foreground">
            Total {MODE_NAMES[mode]} · {sorted.length} transaksi
          </span>
          <span className="text-base leading-tight font-bold tabular-nums">
            Rp{total.toLocaleString("id-ID")}
          </span>
        </div>
      </div>
    </div>
  );
}

function PhoneRecordsLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat riwayat"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-1 px-3 py-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-none border border-border bg-card p-2.5">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-28 rounded-none" />
              <Skeleton className="h-4 w-20 rounded-none" />
            </div>
            <Skeleton className="mt-2 h-3 w-40 rounded-none" />
            <Skeleton className="mt-2 h-4 w-24 rounded-none" />
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t-2 border-foreground px-3 py-2">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-3 w-24 rounded-none" />
          <Skeleton className="h-5 w-28 rounded-none" />
        </div>
      </div>
    </div>
  );
}

function PhoneFilterSheet({
  open,
  onOpenChange,
  filter,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filter: ReturnType<typeof useMethodFilter>;
}) {
  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Kategori Pembayaran"
      description="Pilih satu atau lebih. Kosongkan untuk menampilkan semua."
      footer={
        <div className="flex items-center gap-2">
          {filter.activeCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              onClick={filter.clear}
            >
              Hapus filter
            </Button>
          ) : null}
          <Button
            type="button"
            className="min-h-11 flex-1"
            onClick={() => onOpenChange(false)}
          >
            Selesai
          </Button>
        </div>
      }
    >
      {filter.res.type === "init" ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <Spinner when /> Memuat metode pembayaran…
        </div>
      ) : filter.res.type === "error" ? (
        <PhoneErrorState
          title="Metode tidak tersedia"
          description="Daftar metode pembayaran gagal dimuat."
          detail={filter.res.error.message}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {filter.groups.map((group) => (
            <PhoneFilterGroup
              key={group.base.id}
              group={group}
              state={filter.kindState(group)}
              subChecked={(sub) => filter.subChecked(group, sub)}
              onToggleKind={() => filter.toggleKind(group)}
              onToggleSub={(sub) => filter.toggleSub(group, sub)}
            />
          ))}
        </div>
      )}
    </PhoneSheet>
  );
}

function PhoneFilterGroup({
  group,
  state,
  subChecked,
  onToggleKind,
  onToggleSub,
}: {
  group: MethodGroup;
  state: KindState;
  subChecked: (sub: Method) => boolean;
  onToggleKind: () => void;
  onToggleSub: (sub: Method) => void;
}) {
  const Icon = KIND_ICON[group.base.kind];
  const active = state !== false;
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-none border p-2",
        active ? "border-primary bg-primary/5" : "border-border bg-card",
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={state === "indeterminate" ? "mixed" : state}
        onClick={onToggleKind}
        className={cn(
          "flex min-h-11 items-center gap-2 rounded-none border px-2 text-left text-xs font-medium",
          state === true
            ? "border-primary bg-primary text-primary-foreground"
            : state === "indeterminate"
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-card text-muted-foreground",
        )}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {METHOD_NAMES[group.base.kind]}
      </button>
      {group.subs.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {group.subs.map((sub) => (
            <button
              key={sub.id}
              type="button"
              role="checkbox"
              aria-checked={subChecked(sub)}
              onClick={() => onToggleSub(sub)}
              className={cn(
                "min-h-11 rounded-none border px-2 text-xs",
                subChecked(sub)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground",
              )}
            >
              {sub.internalName}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
