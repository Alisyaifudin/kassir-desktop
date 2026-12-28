import { useMemo } from "react";
import {
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  ChevronRight,
  HandCoins,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDate } from "~/lib/date";
import { cn } from "~/lib/utils";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import type { DebtRecord } from "~/services/record";
import { Link } from "~/services/route/react";
import { debtSource, pageData } from "../data";
import { useSort } from "../use-sort";
import { sortDebt, totalDebt, type DebtSortBy, type DebtSortDir } from "../util-debt";

export function PhoneDebtPage() {
  return (
    <pageData.Provider sources={{ records: debtSource() }}>
      <Screen />
    </pageData.Provider>
  );
}

function Screen() {
  const refresh = pageData.useRefresh();
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "debt-list"));
  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div className="mb-3">
          <p className="text-sm text-muted-foreground">
            Pantau dan kelola catatan utang pelanggan
          </p>
        </div>
        <pageData.Gate
          keys={["records"]}
          pulse={<DebtLoading />}
          error={(error) => (
            <PhoneErrorState
              title="Utang bermasalah"
              description="Daftar utang pelanggan gagal dimuat."
              detail={error.message}
              onRetry={() => refresh("records")}
            />
          )}
        >
          {({ records }) => <DebtContent records={records} />}
        </pageData.Gate>
      </div>
    </main>
  );
}

function DebtContent({ records }: { records: DebtRecord[] }) {
  const [{ sortBy, sortDir }, setSort] = useSort();
  const sorted = useMemo(
    () => sortDebt(records, sortBy, sortDir),
    [records, sortBy, sortDir],
  );
  const total = useMemo(() => totalDebt(records), [records]);

  function sortByField(by: DebtSortBy) {
    if (sortBy === by) {
      setSort(by, sortDir === "asc" ? "desc" : "asc");
      return;
    }
    setSort(by, sortDir);
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300">
            <HandCoins aria-hidden="true" className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">Total Utang</span>
            <span className="text-xs text-muted-foreground">
              Akumulasi seluruh piutang pelanggan
            </span>
          </div>
        </div>
        <p className="shrink-0 text-right text-2xl font-bold tabular-nums">
          Rp{total.toLocaleString("id-ID")}
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">Urutkan</span>
        <div role="row" className="flex items-center gap-1">
          <SortControl
            label="Tanggal"
            active={sortBy === "paidAt"}
            direction={sortBy === "paidAt" ? sortDir : undefined}
            onSort={() => sortByField("paidAt")}
          />
          <SortControl
            label="Total"
            active={sortBy === "total"}
            direction={sortBy === "total" ? sortDir : undefined}
            onSort={() => sortByField("total")}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span role="status">{sorted.length} catatan</span>
        <span>{sortDir === "desc" ? "Terbesar lebih dulu" : "Terkecil lebih dulu"}</span>
      </div>

      {sorted.length === 0 ? (
        <PhoneEmptyState
          icon={<HandCoins className="size-6" />}
          title="Belum ada utang"
          description="Piutang pelanggan yang belum lunas akan muncul di sini."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {sorted.map((record) => {
            const customer = record.customerName.trim();
            const customerLabel = customer === "" ? "Tanpa pelanggan" : customer;
            const note = record.note.trim();
            const noteLabel = note === "" ? "Belum dibayar" : note;
            return (
              <li key={record.id}>
                <Link
                  to={`/records/${record.id}?tab=detail`}
                  behavior="push"
                  aria-label={`Buka catatan ${customerLabel} ${formatCurrency(record.total, record.fix)}`}
                  className="flex min-h-16 min-w-0 items-center justify-between gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="min-w-0 break-words font-semibold">{customerLabel}</span>
                    <span className="min-w-0 break-words text-xs tabular-nums text-muted-foreground">
                      {noteLabel} · {formatDate(record.paidAt, "long").replaceAll("-", "/")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-right font-semibold tabular-nums">
                      {formatCurrency(record.total, record.fix)}
                    </span>
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <ChevronRight aria-hidden="true" className="size-5" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <section className="rounded-2xl border bg-card p-4 text-sm shadow-sm">
        <h2 className="font-semibold">Tentang utang pelanggan</h2>
        <p className="mt-1 text-muted-foreground">
          Catatan muncul dari transaksi dengan pembayaran kredit yang belum dilunasi. Ketuk kartu
          untuk membuka rincian atau melunasinya.
        </p>
      </section>
    </div>
  );
}

function SortControl({
  label,
  active,
  direction,
  onSort,
}: {
  label: string;
  active: boolean;
  direction?: DebtSortDir;
  onSort: () => void;
}) {
  const suffix = direction === undefined ? "" : direction === "asc" ? ", naik" : ", turun";
  const ariaSort =
    active && direction !== undefined
      ? direction === "asc"
        ? "ascending"
        : "descending"
      : "none";
  return (
    <div role="columnheader" aria-sort={ariaSort}>
      <Button
        type="button"
        size="sm"
        variant={active ? "default" : "outline"}
        aria-pressed={active}
        aria-label={`Urutkan menurut ${label}${suffix}`}
        onClick={onSort}
        className={cn("min-h-11 gap-1 rounded-xl")}
      >
        {label}
        {active && direction !== undefined ? (
          direction === "desc" ? (
            <ArrowDownWideNarrow aria-hidden="true" className="size-4" />
          ) : (
            <ArrowDownNarrowWide aria-hidden="true" className="size-4" />
          )
        ) : null}
      </Button>
    </div>
  );
}

function DebtLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat utang" className="flex flex-col gap-3">
      <Skeleton className="h-20 w-full rounded-2xl" />
      <div className="flex justify-between gap-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-11 w-48 rounded-xl" />
      </div>
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="rounded-2xl border bg-card p-3 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-28" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="size-11 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function formatCurrency(value: number, fix: number) {
  return `Rp${value.toLocaleString("id-ID", {
    minimumFractionDigits: fix,
    maximumFractionDigits: fix,
  })}`;
}
