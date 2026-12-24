import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "~/services/route/react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Package,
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
import { useImageUrl } from "~/hooks/use-image";
import { SEARCH_DELAY } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { rupiah } from "~/components/cart/util-rupiah";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneFabLink } from "~/phone/ui/PhoneFab";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { service } from "~/services";
import type { Category } from "~/services/category";
import type { Product } from "~/services/product";
import { isPublished } from "~/services/product";
import { pageData } from "../data";
import { filterProducts } from "../use-filtered";
import { PAGE_SIZES, type ListState, type ListStatePatch, type SortBy } from "../use-list-state";
import { useListState } from "../use-list-state";
import { priceRange } from "../z-ProductBits";
import { listingInitials } from "~/components/cart/listing-initials";
import { PhoneFilterSheet } from "./PhoneFilterSheet";
import { PhoneStockPill, PhoneStatusBadges, productCode } from "./ui";

const SORT_LABELS: Record<SortBy, string> = {
  score: "Skor",
  name: "Nama",
  price: "Harga",
  capital: "Modal",
  stock: "Stok",
  updated: "Terbaru",
};

export function PhoneProductsPage() {
  return (
    <pageData.Provider
      sources={{ products: service.product.get.changes, categories: service.category.get.changes }}
    >
      <List />
    </pageData.Provider>
  );
}

function List() {
  const { state, set } = useListState();
  const role = useUser().role;
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "products-list"));

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <Toolbar state={state} set={set} />
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-20">
        <pageData.Gate
          keys={["products", "categories"]}
          pulse={<Loading />}
          error={(error) => (
            <PhoneErrorState
              title="Produk gagal dimuat"
              description="Daftar produk belum bisa dibaca. Coba lagi sebentar."
              detail={error.message}
            />
          )}
        >
          {({ products, categories }) => (
            <Rows products={products} categories={categories} state={state} set={set} />
          )}
        </pageData.Gate>
      </div>
      {role === "admin" ? <PhoneFabLink to="/products/new" label="Tambah produk" /> : null}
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
  const activeCount =
    state.kinds.length +
    state.categories.length +
    (state.stock !== "all" ? 1 : 0) +
    (state.margin !== "all" ? 1 : 0) +
    (state.publish !== "all" ? 1 : 0);
  const hasQuery = state.q.trim() !== "";
  const sortOptions = (Object.keys(SORT_LABELS) as SortBy[]).filter(
    (value) => value !== "score" || hasQuery,
  );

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
            <SelectTrigger className="h-11 w-full min-w-0 px-2 text-sm" aria-label="Urutkan produk">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortOptions.map((value) => (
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
          disabled={state.sort === "score"}
          onClick={() => set({ dir: state.dir === "asc" ? "desc" : "asc" })}
        >
          {state.dir === "asc" ? <ArrowUp className="size-5" /> : <ArrowDown className="size-5" />}
        </Button>
      </div>
      <PhoneFilterSheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        state={state}
        set={set}
      />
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
        placeholder="Cari produk, listing, atau kode..."
        aria-label="Cari produk, listing, atau kode"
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
  products,
  categories,
  state,
  set,
}: {
  products: Product[];
  categories: Category[];
  state: ListState;
  set: (patch: ListStatePatch) => void;
}) {
  const filtered = useMemo(() => filterProducts(products, state, categories), [products, categories, state]);
  const totalPage = Math.max(1, Math.ceil(filtered.length / state.size));
  const page = Math.min(state.page, totalPage);
  const start = (page - 1) * state.size;
  const items = filtered.slice(start, start + state.size);

  if (filtered.length === 0) {
    const isFiltered = products.length > 0;
    return (
      <PhoneEmptyState
        icon={<Package className="size-6" />}
        title={isFiltered ? "Tidak ada produk yang cocok" : "Belum ada produk"}
        description={
          isFiltered
            ? `Tidak ada dari ${products.length} produk yang cocok dengan filter ini.`
            : "Tambahkan produk pertama agar katalog bisa dipakai di kasir."
        }
        action={
          isFiltered ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 min-h-11"
              onClick={() =>
                set({ q: "", kinds: [], categories: [], stock: "all", margin: "all", publish: "all" })
              }
            >
              Reset filter
            </Button>
          ) : undefined
        }
      />
    );
  }

  const from = start + 1;
  const to = Math.min(start + state.size, filtered.length);

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {state.q.trim() !== ""
            ? `${filtered.length} produk ditemukan`
            : `${filtered.length} produk`}
        </span>
        <span className="shrink-0 tabular-nums">
          {from}–{to} dari {filtered.length}
        </span>
      </div>

      <ul className="flex flex-col gap-2.5" aria-label="Daftar produk">
        {items.map((product) => (
          <PhoneProductCard key={product.id} product={product} />
        ))}
      </ul>

      <Pagination state={state} set={set} total={filtered.length} page={page} />
    </div>
  );
}

function PhoneProductCard({ product }: { product: Product }) {
  const published = isPublished(product);
  const code = productCode(product);
  const coverUrl = useImageUrl(product.cover?.name ?? null, product.cover?.mime ?? null);
  return (
    <li data-product-id={product.id}>
      <article
        className={cn(
          "flex min-w-0 items-start gap-3 rounded-2xl border bg-card p-3",
          !published && "border-dashed border-amber-400/60 bg-amber-500/[0.04]",
        )}
      >
        <span className="flex size-14 shrink-0 items-center justify-center self-start overflow-hidden rounded-none border border-border bg-muted/40">
          {coverUrl !== null ? (
            <img
              src={coverUrl}
              alt=""
              draggable={false}
              className="size-full object-cover"
            />
          ) : (
            <span className="text-base font-semibold tracking-wide text-muted-foreground select-none">
              {listingInitials(product.name)}
            </span>
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={cn(
                  "line-clamp-2 break-words text-sm font-medium leading-snug",
                  !published && "text-muted-foreground",
                )}
              >
                {product.name}
              </span>
              {code === null ? null : (
                <span className="truncate font-mono text-xs text-muted-foreground">{code}</span>
              )}
            </div>
            <Link
              to={`/products/${product.id}`}
              behavior="push"
              aria-label={`Buka ${product.name}`}
              title="Buka detail"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-none bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <ExternalLink className="size-5" />
            </Link>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {product.listings.length} data
            </span>
            <PhoneStockPill product={product} />
            <PhoneStatusBadges product={product} />
          </div>
          <div className="flex min-w-0 items-end justify-between gap-2">
            <span className="min-w-0 truncate text-[15px] font-medium text-primary tabular-nums">
              {priceRange(product)}
            </span>
            <span
              className="shrink-0 text-[11px] text-muted-foreground tabular-nums"
              title="Modal tertinggi per pcs dari lot stok"
            >
              Modal {rupiah(product.maxCapital)}
            </span>
          </div>
        </div>
      </article>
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

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat produk">
      <Skeleton className="h-4 w-40 rounded" />
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: 6 }).map((_, index) => (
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
