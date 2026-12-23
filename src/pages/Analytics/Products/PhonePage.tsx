import { useMemo, useState } from "react";
import { Stream } from "effect";
import { useDebounce } from "use-debounce";
import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Package,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Link } from "~/services/route/react";
import { Loader, useQuery } from "~/components/Loader";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { MODE_NAMES, SEARCH_DELAY } from "~/lib/constants";
import { formatDate, formatTime } from "~/lib/date";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import type { ProductGroup, ProductInstance } from "~/services/analytics";
import type { RecordMode } from "~/services/record";
import { Button } from "~/components/ui/button";
import { useRange } from "../use-range";
import { useOpenLines, useOpenProduct } from "./use-open";
import { useSort, type SortBy } from "./use-sort";
import { money } from "../z-Chart";
import {
  PhoneAnalyticsBoundary,
  PhoneAnalyticsLoading,
  PhoneStat,
  PhoneStatGrid,
} from "../phone-parts";

const SORT_LABELS: Record<SortBy, string> = {
  name: "Nama",
  qty: "Qty",
  revenue: "Omzet",
  margin: "Laba",
  lines: "Baris",
};

const SORT_OPTIONS: { id: SortBy; desc: boolean; label: string }[] = [
  { id: "revenue", desc: true, label: "Omzet terbesar" },
  { id: "revenue", desc: false, label: "Omzet terkecil" },
  { id: "margin", desc: true, label: "Laba terbesar" },
  { id: "margin", desc: false, label: "Laba terkecil" },
  { id: "qty", desc: true, label: "Qty terbanyak" },
  { id: "qty", desc: false, label: "Qty tersedikit" },
  { id: "lines", desc: true, label: "Baris terbanyak" },
  { id: "lines", desc: false, label: "Baris tersedikit" },
  { id: "name", desc: false, label: "Nama A–Z" },
  { id: "name", desc: true, label: "Nama Z–A" },
];

/** Phone Produk: mode toggle, 2x2 totals, search/sort and product cards. */
export default function PhoneProductsPage() {
  const { from, to } = useRange();
  const [mode, setMode] = useState<RecordMode>("incoming");
  const res = useQuery(
    () => Stream.fromEffect(service.analytics.get.productGroups(from, to, mode)),
    [from, to, mode],
  );

  return (
    <PhoneAnalyticsBoundary>
      <Loader res={res} fallback={<PhoneAnalyticsLoading />}>
        {({ data }) => <Body groups={data} from={from} to={to} mode={mode} onMode={setMode} />}
      </Loader>
    </PhoneAnalyticsBoundary>
  );
}

function Body({
  groups,
  from,
  to,
  mode,
  onMode,
}: {
  groups: ProductGroup[];
  from: number;
  to: number;
  mode: RecordMode;
  onMode: (mode: RecordMode) => void;
}) {
  const totals = useMemo(() => {
    let omzet = 0;
    let laba = 0;
    let costed = 0;
    let lines = 0;
    for (const row of groups) {
      omzet += row.revenue;
      laba += row.margin;
      costed += row.costed;
      lines += row.lines;
    }
    return { omzet, laba, costed, lines };
  }, [groups]);
  const uncosted = totals.lines - totals.costed;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Jenis transaksi">
        {(["incoming", "outcoming"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={mode === option}
            onClick={() => onMode(option)}
            className={cn(
              "min-h-11 rounded-lg text-sm font-medium transition-colors",
              mode === option
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:bg-background/60",
            )}
          >
            {MODE_NAMES[option]}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border bg-card px-6 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Package aria-hidden="true" className="size-6" />
          </span>
          <p className="text-base font-medium">Belum ada barang</p>
          <p className="text-sm text-muted-foreground">
            Belum ada barang pada periode ini. Coba ubah rentang tanggal atau mode transaksi.
          </p>
        </div>
      ) : (
        <>
          <PhoneStatGrid>
            <PhoneStat
              label="Total omzet"
              value={money(totals.omzet)}
              hint={`dari ${totals.lines} baris`}
            />
            <PhoneStat
              label="Total laba"
              value={totals.costed === 0 ? "—" : money(totals.laba)}
              hint={
                totals.costed === 0
                  ? "belum ada baris bermodal"
                  : uncosted === 0
                    ? `${totals.costed} baris bermodal`
                    : `${totals.costed} bermodal · ${uncosted} tanpa modal`
              }
              tone={totals.costed === 0 ? undefined : "text-emerald-600 dark:text-emerald-400"}
            />
            <PhoneStat
              label="Produk"
              value={groups.length.toLocaleString("id-ID")}
              hint="barang berbeda"
            />
            <PhoneStat label="Baris" value={totals.lines.toLocaleString("id-ID")} hint="baris transaksi" />
          </PhoneStatGrid>

          <ProductsList groups={groups} from={from} to={to} mode={mode} />

          <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            {mode === "outcoming"
              ? "Laba keluar hanya dijumlah dari baris yang modalnya tercatat dan tidak lebih tinggi dari harga jualnya."
              : "Laba hanya dijumlah dari baris yang modalnya tercatat dan tidak lebih tinggi dari harga jualnya. Baris tanpa modal tepercaya tidak dihitung sebagai kerugian."}
          </p>
        </>
      )}
    </div>
  );
}

function ProductsList({
  groups,
  from,
  to,
  mode,
}: {
  groups: ProductGroup[];
  from: number;
  to: number;
  mode: RecordMode;
}) {
  const [sorting, setSorting] = useSort();
  const [open, setOpen] = useOpenProduct();
  const [filter, setFilter] = useState("");
  const [query] = useDebounce(filter, SEARCH_DELAY);
  const active = sorting[0] ?? { id: "revenue", desc: true };
  const sortId = active.id as SortBy;
  const sortDesc = active.desc;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered =
      needle === "" ? groups : groups.filter((row) => row.name.toLowerCase().includes(needle));
    return [...filtered].sort((a, b) => {
      const direction = sortDesc ? -1 : 1;
      if (sortId === "name") return a.name.localeCompare(b.name) * direction;
      const left = a[sortId];
      const right = b[sortId];
      return (left - right) * direction || a.name.localeCompare(b.name);
    });
  }, [groups, query, sortId, sortDesc]);

  const sortValue = `${sortId}:${sortDesc ? "desc" : "asc"}`;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Semua produk</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {visible.length} produk
        </span>
      </div>

      <Input
        value={filter}
        onChange={(event) => setFilter(event.currentTarget.value)}
        placeholder="Cari produk"
        aria-label="Cari produk"
        className="min-h-11 w-full rounded-xl text-sm"
      />

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Urutkan</span>
        <span className="relative">
          <select
            aria-label="Urutkan produk"
            value={sortValue}
            onChange={(event) => {
              const [id, dir] = event.currentTarget.value.split(":");
              setSorting([{ id: id as SortBy, desc: dir === "desc" }]);
            }}
            className="min-h-11 w-full appearance-none rounded-xl border border-border bg-card px-3 pr-9 text-sm"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={`${option.id}:${option.desc}`} value={`${option.id}:${option.desc ? "desc" : "asc"}`}>
                {SORT_LABELS[option.id]} · {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
        </span>
      </label>

      {visible.length === 0 ? (
        <p className="rounded-2xl border bg-card p-4 text-center text-sm text-muted-foreground">
          Tidak ada produk yang cocok dengan pencarian.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {visible.map((group) => {
            const expanded = open === group.key;
            return (
              <div key={group.key} className="overflow-hidden rounded-2xl border bg-card">
                <div className="flex items-stretch">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : group.key)}
                    className="flex min-h-11 min-w-0 flex-1 items-start justify-between gap-2 p-3 text-left"
                  >
                    <span className="flex min-w-0 items-start gap-2">
                      {expanded ? (
                        <ChevronDown aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm font-medium">{group.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          Qty {group.qty.toLocaleString("id-ID")} · {group.lines} baris
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                      <span className="text-sm font-semibold tabular-nums">{money(group.revenue)}</span>
                      <span
                        className={cn(
                          "text-xs tabular-nums",
                          group.costed === 0
                            ? "text-muted-foreground"
                            : "text-emerald-600 dark:text-emerald-400",
                        )}
                      >
                        {group.costed === 0 ? "Laba —" : `Laba ${money(group.margin)}`}
                      </span>
                    </span>
                  </button>
                  {group.productId === null ? null : (
                    <Link
                      to={`/products/${group.productId}`}
                      behavior="push"
                      aria-label={`Buka produk ${group.name}`}
                      className="flex w-11 shrink-0 items-center justify-center self-stretch text-muted-foreground hover:bg-muted/50"
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                    </Link>
                  )}
                </div>
                {expanded ? (
                  <Instances group={group} from={from} to={to} mode={mode} />
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const INSTANCE_PAGE_SIZE = 10;

function Instances({
  group,
  from,
  to,
  mode,
}: {
  group: ProductGroup;
  from: number;
  to: number;
  mode: RecordMode;
}) {
  const [asked, setPage] = useOpenLines();
  const pages = Math.max(1, Math.ceil(group.lines / INSTANCE_PAGE_SIZE));
  const page = Math.min(asked, pages);
  const res = useQuery(
    () =>
      Stream.fromEffect(
        service.analytics.get.productInstances(
          from,
          to,
          mode,
          group.key,
          INSTANCE_PAGE_SIZE,
          (page - 1) * INSTANCE_PAGE_SIZE,
        ),
      ),
    [from, to, mode, group.key, page],
    { keepPrevious: true },
  );

  return (
    <div className="border-t bg-muted/20 p-3">
      <Loader
        res={res}
        fallback={
          <div className="flex flex-col gap-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        }
      >
        {({ data }) => (
          <div className="flex flex-col gap-2">
            {data.map((line, index) => (
              <InstanceCard key={`${line.recordId}-${index}`} line={line} />
            ))}
            {pages > 1 ? (
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {(page - 1) * INSTANCE_PAGE_SIZE + 1}–
                  {(page - 1) * INSTANCE_PAGE_SIZE + data.length} dari {group.lines}
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    <ArrowUp aria-hidden="true" className="size-4 rotate-180" />
                    Sebelumnya
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    disabled={page >= pages}
                    onClick={() => setPage(page + 1)}
                  >
                    Berikutnya
                    <ArrowDown aria-hidden="true" className="size-4 rotate-180" />
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </Loader>
    </div>
  );
}

function InstanceCard({ line }: { line: ProductInstance }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-card p-2.5">
      <Link
        to={`/records/${line.recordId}`}
        behavior="push"
        className="min-w-0 truncate text-sm font-medium underline-offset-4 hover:underline"
      >
        {line.name}
      </Link>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="truncate tabular-nums">
          {formatDate(line.at)} {formatTime(line.at)}
        </span>
        <span className="shrink-0 tabular-nums">
          {line.qty.toLocaleString("id-ID")}
          {line.unit > 1 ? ` × ${line.unit}` : ""}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm tabular-nums">
        <span>{money(line.total)}</span>
        <span className="text-emerald-600 dark:text-emerald-400">
          {believable(line) ? `Laba ${money(line.total - line.capital * line.qty)}` : "Laba —"}
        </span>
      </div>
    </div>
  );
}

function believable(line: ProductInstance): boolean {
  return line.capital > 0 && line.capital <= line.price;
}
