import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { Effect, Stream } from "effect";
import { useDebounce } from "use-debounce";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRight, PackageOpen, Plus, Search } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useQuery } from "~/components/Loader";
import { ReservedSkeleton } from "~/components/page-data";
import { Skeleton } from "~/components/ui/skeleton";
import { useImageUrl } from "~/hooks/use-image";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneCompactEmpty } from "./PhoneCompact";
import { cn } from "~/lib/utils";
import { generateId } from "~/lib/random";
import { SEARCH_DELAY, type ValueKind } from "~/lib/constants";
import { service } from "~/services";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import type { Combo } from "~/services/combo";
import type { Listing } from "~/services/listing";
import { getComboIndex, searchCombos } from "~/lib/search/combos";
import { getListingIndex, searchListings } from "~/lib/search/listings";
import { norm } from "~/lib/search/normalize";
import {
  lineGrandTotal,
  purchaseTotal,
  recalcDiscounts,
  roundMoney,
  withDerivedDiscounts,
} from "~/lib/purchase";
import { rupiah } from "~/components/cart/util-rupiah";
import { listingInitials } from "~/components/cart/listing-initials";
import type { DiscountLine, Line } from "~/components/cart/types";
import type { LineIssue } from "~/components/cart/code-issues";
import { PhoneLineCard } from "./PhoneLineCard";
import { PhoneProductPeek, type PhonePeekTarget } from "./PhoneProductPeek";

type ListingHit = { kind: "listing"; listing: Listing };
type ComboHit = {
  kind: "combo";
  combo: Combo;
  components: Listing[];
  comboExtras: { kind: ValueKind; value: number }[];
  extraNames: string[];
  summary: string;
};
type PhoneSearchHit = ListingHit | ComboHit;

function blankLine(): Line {
  return {
    id: generateId(),
    name: "",
    code: "",
    unit: 1,
    price: 0,
    qty: 1,
    discounts: [{ id: generateId(), value: 0, kind: "percent", eff: 0, total: 0 }],
  };
}

function patchLine(line: Line, patch: Partial<Line>): Line {
  const next = { ...line, ...patch };
  if (next.price === line.price && next.qty === line.qty) return next;
  return withDerivedDiscounts(next);
}

const ResultRow = memo(function ResultRow({
  hit,
  fix,
  onPick,
}: {
  hit: PhoneSearchHit;
  fix: number;
  onPick: (hit: PhoneSearchHit) => void;
}) {
  if (hit.kind === "listing") {
    const listing = hit.listing;
    const meta =
      listing.code !== null && listing.code.trim() !== ""
        ? `Kode ${listing.code}`
        : listing.unit > 1
          ? `Tanpa kode · isi ${listing.unit}`
          : "Tanpa kode";
    return (
      <ResultCard
        ariaLabel={`Tambah ${listing.name}`}
        cover={listing.cover}
        name={listing.name}
        meta={meta}
        price={rupiah(listing.price, fix)}
        stock={listing.stock}
        onPick={() => onPick(hit)}
      />
    );
  }
  return <ComboResultCard hit={hit} fix={fix} onPick={() => onPick(hit)} />;
});

const ComboResultCard = memo(function ComboResultCard({
  hit,
  fix,
  onPick,
}: {
  hit: ComboHit;
  fix: number;
  onPick: () => void;
}) {
  const { price, stock } = useMemo(() => comboPricing(hit, fix), [hit, fix]);
  return (
    <ResultCard
      ariaLabel={`Tambah combo ${hit.combo.name}`}
      cover={hit.combo.cover}
      name={hit.combo.name}
      meta={`Kombo · ${hit.summary || `${hit.components.length} listing`}`}
      price={rupiah(price, fix)}
      stock={stock}
      onPick={onPick}
    />
  );
});

/** Combo price/stock is only needed by the rows that are actually mounted. */
function comboPricing(hit: ComboHit, fix: number): { price: Decimal; stock: number } {
  let subtotal = new Decimal(0);
  const components: Listing[] = [];
  for (const component of hit.combo.components) {
    const listing = hit.components.find((item) => item.id === component.listingId);
    if (listing === undefined) continue;
    components.push(listing);
    const discounts = recalcDiscounts(
      listing.price,
      component.quantity,
      component.discounts.map((discount) => ({
        id: discount.id,
        value: discount.value,
        kind: discount.kind,
        eff: 0,
        total: 0,
      })),
    );
    subtotal = subtotal.plus(
      lineGrandTotal({
        price: listing.price,
        qty: component.quantity,
        discounts,
      }),
    );
  }
  const price = roundMoney(purchaseTotal(hit.comboExtras, subtotal), fix);
  const stock =
    components.length === 0 ? 0 : Math.min(...components.map((listing) => listing.stock));
  return { price, stock };
}

const ResultCard = memo(function ResultCard({
  ariaLabel,
  cover,
  name,
  meta,
  price,
  stock,
  onPick,
}: {
  ariaLabel: string;
  cover: { name: string; mime: "image/png" | "image/jpeg" | "image/webp" } | null;
  name: string;
  meta: string;
  price: string;
  stock: number;
  onPick: () => void;
}) {
  const url = useImageUrl(cover?.name ?? null, cover?.mime ?? null);
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onPick}
      className="flex min-h-[96px] w-full items-center gap-2 rounded-none border-b border-border bg-card p-2 text-left text-card-foreground transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-none border border-border bg-muted/40">
        {url !== null ? (
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <span className="text-2xl font-semibold tracking-wide text-muted-foreground select-none">
            {listingInitials(name)}
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[13px] leading-tight font-medium">{name}</span>
        <span className="truncate text-[10px] leading-tight text-muted-foreground">{meta}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-2">
          <span className="text-xs font-medium tabular-nums">{price}</span>
          <span
            className={cn(
              "shrink-0 text-[10px] tabular-nums text-muted-foreground",
              stock <= 0 && "text-destructive",
            )}
          >
            Stok {stock}
          </span>
        </span>
      </span>
    </button>
  );
});

function VirtualResultList({
  hits,
  fix,
  onPick,
}: {
  hits: PhoneSearchHit[];
  fix: number;
  onPick: (hit: PhoneSearchHit) => void;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [canVirtualize, setCanVirtualize] = useState(true);
  const virtualizer = useVirtualizer({
    count: hits.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 96,
    overscan: 4,
  });

  useLayoutEffect(() => {
    setCanVirtualize((parentRef.current?.clientHeight ?? 0) > 0);
  }, []);

  useEffect(() => {
    parentRef.current?.scrollTo({ top: 0 });
  }, [hits]);

  return (
    <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {!canVirtualize ? (
        <div className="flex flex-col border-t border-border">
          {hits.map((hit) => (
            <ResultRow
              key={
                hit.kind === "listing" ? `listing:${hit.listing.id}` : `combo:${hit.combo.id}`
              }
              hit={hit}
              fix={fix}
              onPick={onPick}
            />
          ))}
        </div>
      ) : (
        <div
          className="relative border-t border-border"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((row) => {
            const hit = hits[row.index];
            if (hit === undefined) return null;
            return (
              <div
                key={row.key}
                className="absolute inset-x-0 top-0"
                style={{ height: row.size, transform: `translateY(${row.start}px)` }}
              >
                <ResultRow hit={hit} fix={fix} onPick={onPick} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Stage one of both phone carts: search the catalogue (listings and combos) and
 * edit the cart's line cards. Same service search and line shape as the desktop
 * grid, rendered as a single column of touch-sized cards.
 */
export function PhoneListingStage({
  mode,
  lines,
  issues,
  fix = 0,
  loading = false,
  onChange,
  onPickCombo,
}: {
  mode: "sale" | "purchase";
  lines: Line[];
  issues: Map<string, LineIssue>;
  fix?: number;
  loading?: boolean;
  onChange: (lines: Line[]) => void;
  onPickCombo?: (combo: Combo) => void;
}) {
  const [input, setInput] = useState("");
  const [query] = useDebounce(input, SEARCH_DELAY);
  const [retry, setRetry] = useState(0);
  const [peek, setPeek] = useState<PhonePeekTarget | null>(null);
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "listing"));
  const searchRef = useRef<HTMLInputElement>(null);
  const combosEnabled = onPickCombo !== undefined;

  const results = useQuery(
    () =>
      Stream.fromEffect(
        Effect.gen(function* () {
          if (query.trim() === "") return [] as PhoneSearchHit[];
          if (!combosEnabled) {
            const matches = yield* service.listing.get.search(query);
            return matches.map((listing): PhoneSearchHit => ({ kind: "listing", listing }));
          }
          const [catalog, combos, extras] = yield* Effect.all([
            service.listing.get.all(),
            service.combo.get.all(),
            service.extra.get.all(),
          ]);
          const extraById = new Map(extras.map((extra) => [extra.id, extra]));
          const catalogById = new Map(catalog.map((listing) => [listing.id, listing]));
          const scored: { hit: PhoneSearchHit; score: number }[] = [];

          for (const hit of searchListings(getListingIndex(catalog), query)) {
            const listing = catalogById.get(hit.id);
            if (listing === undefined) continue;
            scored.push({ hit: { kind: "listing", listing }, score: hit.score });
          }

          const comboById = new Map(combos.map((combo) => [combo.id, combo]));
          for (const hit of searchCombos(
            getComboIndex(combos, { listings: catalog, extras }),
            query,
          )) {
            const combo = comboById.get(hit.id);
            if (combo === undefined) continue;
            const components = combo.components.flatMap((component) => {
              const listing = catalogById.get(component.listingId);
              return listing === undefined ? [] : [listing];
            });
            const comboExtras = combo.extras.flatMap((item) => {
              const preset = extraById.get(item.extraId);
              return preset === undefined ? [] : [{ kind: preset.kind, value: preset.value }];
            });
            const extraNames = combo.extras.flatMap((item) => {
              const preset = extraById.get(item.extraId);
              if (preset === undefined) return [];
              const value = preset.kind === "percent" ? `${preset.value}%` : rupiah(preset.value);
              return [`${preset.name} ${value}`];
            });
            const summary = components
              .slice(0, 2)
              .map((listing) => listing.name)
              .join(", ");
            const remaining = components.length - 2;
            scored.push({
              score: hit.score,
              hit: {
                kind: "combo",
                combo,
                components,
                comboExtras,
                extraNames,
                summary: remaining > 0 ? `${summary} +${remaining}` : summary,
              },
            });
          }

          return scored.sort((left, right) => right.score - left.score).map(({ hit }) => hit);
        }),
      ),
    [query, combosEnabled, fix, retry],
    { keepPrevious: true },
  );

  const typed = input.trim();
  const shown = typed !== "";
  // Which text the answers in `results` belong to. `useQuery` keeps the previous
  // answer while a new debounced query resolves, so comparing `query` with the
  // typed text is not enough: that would treat the old answer as the answer for
  // the new text and flash "Barang tidak ditemukan" before the results arrive.
  // Track the answer by identity, the same way the desktop listing search does.
  const answeredData = useRef<unknown>(null);
  const answeredFor = useRef<string | null>(null);
  const answer: unknown =
    results.type === "success"
      ? results.data
      : results.type === "error"
        ? results.error
        : undefined;
  if (answer !== undefined && answeredData.current !== answer) {
    answeredData.current = answer;
    answeredFor.current = query;
  }
  const settled = typed !== "" && (answeredFor.current ?? "").trim() === typed;
  const resultsHits = settled && results.type === "success" ? results.data : [];
  const searchError = settled && results.type === "error" ? results.error.message : null;

  function clearSearch() {
    setInput("");
    searchRef.current?.focus();
  }

  function addListing(listing: Listing) {
    const existing = lines.find((line) => line.listingId === listing.id);
    if (existing !== undefined) {
      onChange([
        patchLine(existing, {
          qty: existing.qty + 1,
          cover: listing.cover,
          productId: listing.productId,
        }),
        ...lines.filter((line) => line.id !== existing.id),
      ]);
    } else {
      const blank: DiscountLine = {
        id: generateId(),
        value: 0,
        kind: "percent",
        eff: 0,
        total: 0,
      };
      const line: Line = withDerivedDiscounts({
        id: generateId(),
        listingId: listing.id,
        name: listing.name,
        code: listing.code ?? "",
        kind: listing.kind,
        unit: listing.unit,
        price: listing.price,
        qty: 1,
        discounts: [blank],
        cover: listing.cover,
        productId: listing.productId,
        base: {
          name: listing.name,
          code: listing.code ?? "",
          unit: listing.unit,
          price: listing.price,
        },
      });
      onChange([line, ...lines]);
    }
    clearSearch();
  }

  function pickCombo(combo: Combo) {
    onPickCombo?.(combo);
    clearSearch();
  }

  function pickHit(hit: PhoneSearchHit) {
    if (hit.kind === "listing") addListing(hit.listing);
    else pickCombo(hit.combo);
  }

  function bestHit(hits: PhoneSearchHit[], text: string): PhoneSearchHit | undefined {
    const code = text.trim().toLowerCase();
    const exactCode = hits.find(
      (hit) => hit.kind === "listing" && hit.listing.code?.toLowerCase() === code,
    );
    if (exactCode !== undefined) return exactCode;
    const exactCombo = hits.find(
      (hit) => hit.kind === "combo" && norm(hit.combo.name) === norm(text),
    );
    return exactCombo ?? hits[0];
  }

  function insertManual() {
    onChange([blankLine(), ...lines]);
    clearSearch();
  }

  function patchExisting(id: string, patch: Partial<Line>) {
    onChange(lines.map((line) => (line.id === id ? patchLine(line, patch) : line)));
  }

  function removeLine(id: string) {
    onChange(lines.filter((line) => line.id !== id));
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="relative z-20 flex h-10 w-full shrink-0 items-stretch border-y border-border bg-background">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={searchRef}
          type="search"
          aria-label={mode === "sale" ? "Cari barang atau kombo" : "Cari barang untuk dibeli"}
          placeholder={
            mode === "sale" ? "Cari barang atau kombo..." : "Cari barang untuk dibeli..."
          }
          value={input}
          onChange={(event) => setInput(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (typed !== "" && results.type === "success" && results.data.length > 0) {
              const pick = bestHit(results.data, typed);
              if (pick !== undefined) pickHit(pick);
            }
          }}
          className="h-10 min-w-0 flex-1 rounded-none border-0 bg-transparent pr-2 pl-8 text-sm shadow-none focus-visible:ring-0"
        />
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col"
        aria-hidden={shown || undefined}
        inert={shown ? true : undefined}
      >
        <button
          type="button"
          aria-label="Manual"
          onClick={insertManual}
          className="flex min-h-10 w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-primary/5 px-2 py-1.5 text-left text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold">
            <Plus className="size-4" />
            Manual
          </span>
          <span className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
            <span className="truncate">{mode === "sale" ? "Tambah transaksi manual" : "Tambah pembelian manual"}</span>
            <ChevronRight className="size-3.5 shrink-0" />
          </span>
        </button>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div className="flex flex-col pt-1">
                {loading ? (
                  <ReservedSkeleton className="flex flex-col gap-1">
                    {Array.from({ length: 2 }).map((_, index) => (
                      <Skeleton key={index} className="h-24 w-full rounded-none" />
                    ))}
                  </ReservedSkeleton>
                ) : null}
                {!loading && lines.length === 0 ? (
                  <div className="border-y border-border bg-card">
                    <PhoneCompactEmpty
                      icon={<PackageOpen className="size-4" />}
                      title={mode === "sale" ? "Belum ada barang" : "Belum ada barang dibeli"}
                      description={
                        mode === "sale"
                          ? "Cari produk atau tambahkan transaksi manual untuk memulai."
                          : "Cari barang untuk dibeli atau tambahkan pembelian manual."
                      }
                    />
                  </div>
                ) : null}
                {!loading && lines.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    <span className="sr-only">
                      {mode === "sale" ? "Keranjang" : "Keranjang pembelian"}
                    </span>
                    {lines.map((line, index) => (
                      <PhoneLineCard
                        key={line.id}
                        mode={mode}
                        line={line}
                        number={lines.length - index}
                        fix={fix}
                        issue={issues.get(line.id)}
                        onChange={(patch) => patchExisting(line.id, patch)}
                        onRemove={() => removeLine(line.id)}
                        onPeek={setPeek}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
        </div>
      </div>

      {shown ? (
        <div className="absolute inset-x-0 top-10 bottom-0 z-10 flex flex-col overflow-hidden bg-background">
          {searchError !== null ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <PhoneErrorState
                title="Pencarian gagal"
                description="Coba lagi atau tambah barang secara manual."
                detail={searchError}
                onRetry={() => setRetry((count) => count + 1)}
                className="mx-0 my-2"
              />
            </div>
          ) : settled && resultsHits.length === 0 ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="border-y border-border bg-card">
                <PhoneCompactEmpty
                  icon={<PackageOpen className="size-4" />}
                  title="Barang tidak ditemukan"
                  description={`Tidak ada hasil untuk "${typed}". Coba kata lain atau tambah manual.`}
                  action={
                    <Button
                      type="button"
                      className="mt-1 h-9 min-h-9 rounded-none border border-foreground bg-foreground px-3 text-xs text-background hover:bg-foreground/90"
                      onClick={insertManual}
                    >
                      <Plus className="size-4" />
                      Tambah manual
                    </Button>
                  }
                />
              </div>
            </div>
          ) : !settled || resultsHits.length === 0 ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div
                className="flex flex-col divide-y divide-border border-y border-border"
                aria-busy="true"
                aria-label="Memuat hasil"
              >
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex min-h-[96px] items-center gap-2 p-2">
                    <Skeleton className="size-20 shrink-0 rounded-none" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-2.5 w-1/2" />
                      <Skeleton className="h-3.5 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex h-[18px] shrink-0 items-center px-2 text-[10px] text-muted-foreground">
                <span className="tabular-nums">{resultsHits.length} hasil</span>
              </div>
              <VirtualResultList hits={resultsHits} fix={fix} onPick={pickHit} />
            </>
          )}
        </div>
      ) : null}

      <PhoneProductPeek target={peek} onClose={() => setPeek(null)} />
    </div>
  );
}
