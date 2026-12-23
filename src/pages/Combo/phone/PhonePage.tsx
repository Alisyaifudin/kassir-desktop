import { useEffect, useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import {
  ArrowDown,
  ArrowUp,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Info,
  LayoutGrid,
  List as ListIcon,
  Package,
  Pencil,
  Plus,
  Search as SearchIcon,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useDebouncedCallback } from "use-debounce";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useUser } from "~/hooks/use-user";
import { SEARCH_DELAY } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { rupiah } from "~/components/cart/util-rupiah";
import { lineGrandTotal, purchaseTotal } from "~/lib/purchase";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { Link } from "~/services/route/react";
import type { Combo } from "~/services/combo";
import type { Extra } from "~/services/extra";
import type { Listing } from "~/services/listing";
import { pageData } from "../data";
import { comboSources } from "../sources";
import { deriveComboDiscounts } from "../Form/types";
import { filterCombos } from "../use-filtered";
import {
  PAGE_SIZES,
  useListState,
  type ContentsFilter,
  type ListState,
  type ListStatePatch,
  type SortBy,
  type StatusFilter,
} from "../use-list-state";
import { PhoneSegmented } from "../../Product/phone/ui";

const SORT_LABELS: Record<SortBy, string> = {
  name: "Nama",
  updated: "Waktu diubah",
  listings: "Jumlah listing",
  extras: "Jumlah tambahan",
};

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "active", label: "Aktif" },
  { value: "inactive", label: "Nonaktif" },
];

const CONTENT_OPTIONS: { value: ContentsFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "listings", label: "Ada listing" },
  { value: "extras", label: "Ada tambahan" },
];

type ComboSummary = {
  total: Decimal | null;
  savings: Decimal;
};

function comboSummary(
  combo: Combo,
  listings: Listing[],
  extras: Extra[],
): ComboSummary {
  const listingById = new Map(listings.map((listing) => [listing.id, listing]));
  const extraById = new Map(extras.map((extra) => [extra.id, extra]));
  let subtotal = new Decimal(0);
  let raw = new Decimal(0);
  let missing = false;
  for (const component of combo.components) {
    const listing = listingById.get(component.listingId);
    if (listing === undefined) {
      missing = true;
      continue;
    }
    const discounts = deriveComboDiscounts(listing.price, component.quantity, component.discounts);
    subtotal = subtotal.plus(
      lineGrandTotal({ price: listing.price, qty: component.quantity, discounts }),
    );
    raw = raw.plus(new Decimal(listing.price).times(component.quantity));
  }
  if (missing) return { total: null, savings: new Decimal(0) };
  const selectedExtras = combo.extras.flatMap(({ extraId }) => {
    const extra = extraById.get(extraId);
    return extra === undefined ? [] : [extra];
  });
  const total = purchaseTotal(selectedExtras, subtotal);
  return { total, savings: raw.minus(subtotal) };
}

export function PhoneCombosPage() {
  const sources = useMemo(() => comboSources(), []);
  return (
    <pageData.Provider sources={sources}>
      <List />
    </pageData.Provider>
  );
}

function List() {
  const { state, set } = useListState();
  const role = useUser().role;

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      <h1 className="sr-only">Combo</h1>
      <Toolbar state={state} set={set} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <pageData.Gate
          keys={["combos", "listings", "extras"]}
          pulse={<Loading view={state.view} />}
          error={(error) => (
            <PhoneErrorState
              title="Combo gagal dimuat"
              description="Daftar combo belum bisa dibaca. Coba lagi sebentar."
              detail={error.message}
            />
          )}
        >
          {({ combos, listings, extras }) => (
            <Rows combos={combos} listings={listings} extras={extras} state={state} set={set} />
          )}
        </pageData.Gate>
      </div>
      {role === "admin" ? (
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <Button asChild className="h-11 w-full">
            <Link to="/combos/new" behavior="push">
              <Plus className="size-5" />
              Buat combo
            </Link>
          </Button>
        </div>
      ) : null}
    </main>
  );
}

function Toolbar({
  state,
  set,
}: {
  state: ListState;
  set: (patch: ListStatePatch) => void;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const activeCount = Number(state.status !== "all") + Number(state.contents !== "all");
  const availableSorts = Object.keys(SORT_LABELS) as SortBy[];

  return (
    <div className="flex shrink-0 flex-col gap-2 border-b bg-background px-4 pb-3 pt-3">
      <PhoneSearch value={state.q} onChange={(q) => set({ q })} />
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0 gap-1.5 px-3 text-sm"
          onClick={() => setFilterOpen(true)}
        >
          <SlidersHorizontal className="size-4" />
          Filter
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          ) : null}
        </Button>
        <div className="min-w-0 flex-1">
          <Select value={state.sort} onValueChange={(value) => set({ sort: value as SortBy })}>
            <SelectTrigger className="h-11 w-full min-w-0 px-2 text-sm" aria-label="Urutkan combo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableSorts.map((value) => (
                <SelectItem key={value} value={value}>
                  {SORT_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          aria-label="Ubah arah urutan"
          onClick={() => set({ dir: state.dir === "asc" ? "desc" : "asc" })}
        >
          {state.dir === "asc" ? <ArrowUp className="size-5" /> : <ArrowDown className="size-5" />}
        </Button>
        <div className="inline-flex h-11 shrink-0 items-center rounded-xl border">
          <Button
            type="button"
            variant="ghost"
            className={cn("h-11 w-11 rounded-xl px-0", state.view === "grid" && "bg-muted")}
            aria-label="Tampilan kartu"
            aria-pressed={state.view === "grid"}
            onClick={() => set({ view: "grid" })}
          >
            <LayoutGrid className="size-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={cn("h-11 w-11 rounded-xl px-0", state.view === "table" && "bg-muted")}
            aria-label="Tampilan tabel"
            aria-pressed={state.view === "table"}
            onClick={() => set({ view: "table" })}
          >
            <ListIcon className="size-5" />
          </Button>
        </div>
      </div>

      <PhoneSheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        title={
          <span className="flex items-center gap-2">
            Filter
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {activeCount} aktif
            </span>
          </span>
        }
        description="Saring combo per status dan isi combo."
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              disabled={activeCount === 0}
              onClick={() => set({ status: "all", contents: "all" })}
            >
              Reset
            </Button>
            <Button type="button" className="min-h-11 flex-[2]" onClick={() => setFilterOpen(false)}>
              Selesai
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Status</span>
            <PhoneSegmented
              value={state.status}
              options={STATUS_OPTIONS}
              onChange={(status) => set({ status })}
              ariaLabel="Status combo"
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Isi combo</span>
            <PhoneSegmented
              value={state.contents}
              options={CONTENT_OPTIONS}
              onChange={(contents) => set({ contents })}
              ariaLabel="Isi combo"
            />
          </div>
        </div>
      </PhoneSheet>
    </div>
  );
}

function PhoneSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const handled = useRef(value);
  const push = useDebouncedCallback((next: string) => {
    handled.current = next;
    onChange(next);
  }, SEARCH_DELAY);

  useEffect(() => {
    if (value === handled.current) return;
    push.cancel();
    handled.current = value;
    setText(value);
  }, [value, push]);

  function clear() {
    push.cancel();
    handled.current = "";
    setText("");
    onChange("");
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
        placeholder="Cari kombo, listing, atau kode..."
        aria-label="Cari kombo, listing, atau kode"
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
  combos,
  listings,
  extras,
  state,
  set,
}: {
  combos: Combo[];
  listings: Listing[];
  extras: Extra[];
  state: ListState;
  set: (patch: ListStatePatch) => void;
}) {
  const filtered = useMemo(
    () => filterCombos(combos, state, listings, extras),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [combos, listings, extras, state.q, state.status, state.contents, state.sort, state.dir],
  );
  const totalPage = Math.max(1, Math.ceil(filtered.length / state.size));
  const page = Math.min(state.page, totalPage);
  const start = (page - 1) * state.size;
  const items = filtered.slice(start, start + state.size);
  const activeCount = filtered.filter((combo) => combo.active).length;

  if (filtered.length === 0) {
    const isFiltered = combos.length > 0;
    return (
      <PhoneEmptyState
        icon={<Package className="size-6" />}
        title={isFiltered ? "Tidak ada combo yang cocok" : "Belum ada combo"}
        description={
          isFiltered
            ? `Tidak ada dari ${combos.length} combo yang cocok dengan filter ini.`
            : "Susun paket combo agar bisa dipilih kasir saat transaksi."
        }
        action={
          isFiltered ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 min-h-11"
              onClick={() => set({ q: "", status: "all", contents: "all" })}
            >
              Reset filter
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {state.view === "table"
            ? `Tabel diringkas jadi kartu di ponsel · ${filtered.length} kombo`
            : state.q.trim() !== ""
              ? `${filtered.length} kombo ditemukan`
              : `${filtered.length} kombo`}
        </span>
        <span className="shrink-0 tabular-nums">{activeCount} aktif</span>
      </div>

      <ul className="flex flex-col gap-2.5" aria-label="Daftar combo">
        {items.map((combo) => (
          <PhoneComboCard key={combo.id} combo={combo} listings={listings} extras={extras} />
        ))}
      </ul>

      <div className="flex gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-3 text-xs leading-relaxed text-primary">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>Combo aktif tampil di halaman Toko dan bisa dipilih kasir saat transaksi.</p>
      </div>

      <Pagination state={state} set={set} total={filtered.length} page={page} />
    </div>
  );
}

function PhoneComboCard({
  combo,
  listings,
  extras,
}: {
  combo: Combo;
  listings: Listing[];
  extras: Extra[];
}) {
  const summary = useMemo(
    () => comboSummary(combo, listings, extras),
    [combo, listings, extras],
  );
  return (
    <li>
      <div className="flex min-w-0 gap-3 rounded-2xl border bg-card p-3">
        <Link
          to={`/combos/${combo.id}`}
          behavior="push"
          aria-label={`Ubah ${combo.name}`}
          className={cn(
            "flex min-w-0 flex-1 items-start gap-3 rounded-xl transition-colors active:bg-accent/40",
            !combo.active && "text-muted-foreground",
          )}
        >
          <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/5 text-primary">
            <Boxes className="size-7" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="line-clamp-2 break-words text-sm font-medium leading-snug">
              {combo.name}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {combo.components.length} listing · {combo.extras.length} tambahan
            </span>
            <span className="mt-1 text-base font-semibold text-foreground tabular-nums">
              {summary.total === null ? "—" : rupiah(summary.total)}
            </span>
            {summary.savings.gt(0) ? (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                Hemat {rupiah(summary.savings)}
              </span>
            ) : null}
          </span>
        </Link>
        <div className="flex shrink-0 flex-col items-end justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
              combo.active
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "bg-muted text-muted-foreground",
            )}
          >
            {combo.active ? "Aktif" : "Nonaktif"}
          </span>
          <Link
            to={`/combos/${combo.id}`}
            behavior="push"
            aria-label={`Ubah ${combo.name}`}
            className="flex size-11 items-center justify-center rounded-xl border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Pencil className="size-4" />
          </Link>
        </div>
      </div>
    </li>
  );
}

function Pagination({
  state,
  set,
  total,
  page,
}: {
  state: ListState;
  set: (patch: ListStatePatch) => void;
  total: number;
  page: number;
}) {
  const totalPage = Math.max(1, Math.ceil(total / state.size));
  const from = total === 0 ? 0 : (page - 1) * state.size + 1;
  const to = Math.min(total, page * state.size);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {from}–{to} dari {total}
        </span>
        <Select value={String(state.size)} onValueChange={(value) => set({ size: Number(value) })}>
          <SelectTrigger className="h-11 w-[110px] text-sm" aria-label="Jumlah per halaman">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option} / hal
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          disabled={page <= 1}
          onClick={() => set({ page: page - 1 })}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="size-5" />
        </Button>
        <span className="text-sm tabular-nums">
          Halaman {page} / {totalPage}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          disabled={page >= totalPage}
          onClick={() => set({ page: page + 1 })}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>
    </div>
  );
}

function Loading({ view }: { view: "grid" | "table" }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat combo" data-view={view}>
      <Skeleton className="h-4 w-40 rounded" />
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 rounded-2xl border bg-card p-3">
            <Skeleton className="size-14 shrink-0 rounded-xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4 rounded" />
              <Skeleton className="h-3 w-1/2 rounded" />
              <Skeleton className="h-4 w-24 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
