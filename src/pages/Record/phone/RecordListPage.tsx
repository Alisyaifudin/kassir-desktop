import { useEffect, useMemo, useState } from "react";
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
import { formatDate, formatTime } from "~/lib/date";
import { capitalize, cn } from "~/lib/utils";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { useNavigate, useSearchParams } from "~/services/route/react";
import type { Method } from "~/services/method";
import type { Record as RecordModel } from "~/services/record";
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
import { useOrder } from "../use-order";
import { useQuery } from "../use-query";
import { recordsTotal } from "../z-Record/total";
import { PhoneRecordItemPage } from "./RecordItemPage";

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
export function PhoneRecordListPage() {
  const [day] = useTime();
  const [search] = useSearchParams();
  const query = search.get("query") ?? "";

  const sources = useMemo(
    () => ({ records: recordsSource(day.start, day.end, query) }),
    [day.start, day.end, query],
  );

  return (
    <pageData.Provider sources={sources} deps={[day.start, day.end, query]}>
      <Screen />
    </pageData.Provider>
  );
}

function Screen() {
  const [selected, setSelected] = useSelected();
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
          className="m-0 min-w-0 shrink-0 space-y-2 border-0 border-b bg-background px-4 pt-3 pb-2"
        >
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

          <div className="flex min-w-0 items-center gap-2">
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
                placeholder="Cari kasir, barang, catatan..."
                aria-label="Cari transaksi"
                className="min-h-11 w-full min-w-0 rounded-xl pl-10 pr-11"
              />
              {queryInput !== "" ? (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={clearSearch}
                  className="absolute right-1 flex size-11 items-center justify-center rounded-full text-muted-foreground"
                >
                  <X className="size-5" />
                </button>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Pencarian komprehensif"
              title="Pencarian komprehensif"
              className="size-11 shrink-0 rounded-xl"
              onClick={() => navigate("/records/search", { behavior: "push" })}
            >
              <FolderSearch className="size-5" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={filter.activeCount > 0 ? "default" : "outline"}
                className="min-h-11 rounded-xl px-3"
                onClick={() => setFilterOpen(true)}
              >
                <SlidersHorizontal className="size-4" />
                Filter
                {filter.activeCount > 0 ? (
                  <span className="rounded-full bg-background/25 px-1.5 text-xs tabular-nums">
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
                  className="size-11"
                  onClick={filter.clear}
                >
                  <X className="size-5" />
                </Button>
              ) : null}
            </div>
            <div role="row" className="flex items-center gap-1" aria-label="Urutkan transaksi">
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
                      className="min-h-11 gap-1 rounded-xl"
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

          <div className="flex items-center gap-1 rounded-xl border bg-background p-1">
            <DayStep />
          </div>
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
                records={records}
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
                onSearch={() => navigate("/records/search", { behavior: "push" })}
              />
            )}
          </pageData.Gate>
        </div>
      </div>

      {selected !== null ? (
        <div className="absolute inset-0 z-30 flex min-h-0 flex-col overflow-hidden bg-background">
          <PhoneRecordItemPage recordId={selected} onBack={() => setSelected(null)} />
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
        className="size-11 shrink-0 rounded-lg"
        onClick={() => setTime(yesterday)}
      >
        <ChevronLeft className="size-5" />
      </Button>
      <PhoneCalendar
        time={time}
        setTime={(next) => setTime(next)}
        className="min-h-11 min-w-0 flex-1 justify-between rounded-lg border-0 bg-transparent px-2 shadow-none hover:bg-muted/50"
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
        className="size-11 shrink-0 rounded-lg"
        onClick={() => setTime(tomorrow)}
      >
        <RowChevron className="size-5" />
      </Button>
    </>
  );
}

function PhoneRecordsBody({
  records,
  mode,
  selection,
  order,
  sort,
  selected,
  onSelect,
  query,
  onReset,
  onSearch,
}: {
  records: RecordModel[];
  mode: "incoming" | "outcoming";
  selection: MethodSelection;
  order: "time" | "total";
  sort: "asc" | "desc";
  selected: string | null;
  onSelect: (id: string) => void;
  query: string;
  onReset: () => void;
  onSearch: () => void;
}) {
  const [day] = useTime();
  const filtered = useMemo(
    () => records.filter((record) => record.mode === mode && matchesMethod(record, selection)),
    [records, mode, selection],
  );
  const sorted = useMemo(() => {
    const sign = sort === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) =>
      order === "time" ? sign * (a.date - b.date) : sign * (a.grandTotal - b.grandTotal),
    );
  }, [filtered, order, sort]);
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
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {formatDate(day.time, "long")}
          </span>
          <span role="status" className="tabular-nums">
            {sorted.length} transaksi
          </span>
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
          <ul className="flex flex-col gap-2">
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
                      "flex min-h-16 w-full min-w-0 flex-col gap-2 rounded-2xl border bg-card p-3 text-left shadow-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
                          {record.isCredit ? (
                            <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                              Kredit
                            </span>
                          ) : null}
                        </span>
                        <span className="min-w-0 truncate text-sm text-muted-foreground">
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
                      <span className="flex flex-wrap gap-1.5">
                        {lines.map((line) => (
                          <span
                            key={line.key}
                            className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground"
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
                      <span className="w-fit rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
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
          <section className="mt-3 rounded-2xl border bg-card p-3 shadow-sm">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Total per metode</h3>
              <span className="text-xs text-muted-foreground">
                {methodTotals.length} metode
              </span>
            </div>
            <dl className="flex flex-col divide-y">
              {methodTotals.map((method) => (
                <div
                  key={method.label}
                  className="flex items-center justify-between gap-3 py-1.5 text-sm"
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

      <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="flex min-w-0 flex-col">
          <span className="text-xs text-muted-foreground">
            Total {MODE_NAMES[mode]} · {sorted.length} transaksi
          </span>
          <span className="text-lg font-bold tabular-nums">
            Rp{total.toLocaleString("id-ID")}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0"
          onClick={onSearch}
        >
          Cari lanjutan
        </Button>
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
      <div className="min-h-0 flex-1 space-y-2 px-4 py-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-2xl border bg-card p-3 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="mt-2 h-3 w-40" />
            <Skeleton className="mt-3 h-5 w-24 rounded-full" />
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t px-4 py-3">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-28" />
        </div>
        <Skeleton className="h-11 w-28" />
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
        "flex flex-col gap-2 rounded-2xl border p-3",
        active ? "border-primary/40 bg-primary/5" : "border-border bg-card",
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={state === "indeterminate" ? "mixed" : state}
        onClick={onToggleKind}
        className={cn(
          "flex min-h-11 items-center gap-2 rounded-full border px-3 text-left text-sm font-medium",
          state === true
            ? "border-transparent bg-primary text-primary-foreground"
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
                "min-h-11 rounded-full border px-3 text-sm",
                subChecked(sub)
                  ? "border-transparent bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground",
              )}
            >
              {sub.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
