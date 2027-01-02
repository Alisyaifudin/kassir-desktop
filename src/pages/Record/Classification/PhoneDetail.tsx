import { useMemo } from "react";
import { useSetPhoneBack, useSetPhoneTitle } from "~/phone/ui/PhoneTitle";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { Effect } from "effect";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import { useMutation } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { Combobox } from "~/components/ui/combobox";
import { Skeleton } from "~/components/ui/skeleton";
import { useSelected } from "~/hooks/use-selected";
import { useLineAccess } from "~/hooks/use-line-access";
import { canViewLine } from "~/lib/record-lines";
import { formatDate, formatTime } from "~/lib/date";
import { discountLabel, discountTotals } from "~/lib/record-discounts";
import { extraAmount, extrasRunningTotals, rupiah } from "~/lib/record-money";
import { roundToFix } from "~/services/record/round";
import { capitalize, cn } from "~/lib/utils";
import { service } from "~/services";
import type { RecordFull } from "~/services/record";
import type { DayRecord, LineClassification } from "~/services/report";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { detailSources, pageData, type Categories } from "./z-Detail/data";
import { incompleteNeighbor } from "./z-Detail/nav";

/**
 * Phone classifier: full-screen record walk with stacked line cards and
 * full-width category fields. Every pick writes immediately, as on desktop.
 */
export function PhoneClassifier({
  records,
  recordId,
  categories,
  onBack,
  onDone,
}: {
  records: DayRecord[];
  recordId: string;
  categories: Categories;
  onBack: () => void;
  onDone: () => void;
}) {
  const sources = useMemo(() => detailSources(recordId), [recordId]);
  useSetPhoneTitle("Klasifikasi");
  useSetPhoneBack(onBack);
  return (
    <pageData.Provider sources={sources} deps={[recordId]}>
      <pageData.Gate
        keys={["record", "lines"]}
        delay={0}
        pulse={<PhoneDetailSkeleton />}
        error={(error) => <PhoneDetailError error={error} />}
      >
        {({ record, lines }) =>
          record === null ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-base font-semibold">Rekaman tidak ditemukan</p>
            </div>
          ) : (
            <ClassifierBody
              record={record}
              lines={lines}
              records={records}
              categories={categories}
              onDone={onDone}
            />
          )
        }
      </pageData.Gate>
    </pageData.Provider>
  );
}

function PhoneDetailError({ error }: { error: { message: string } }) {
  const refresh = pageData.useRefresh();
  return (
    <PhoneErrorState
      title="Klasifikasi gagal dimuat"
      description="Rekaman ini belum bisa dibaca. Coba lagi setelah masalahnya hilang."
      detail={error.message}
      onRetry={() => refresh("record", "lines")}
      className="mx-0 my-0"
    />
  );
}

function ClassifierBody({
  record,
  lines,
  records,
  categories,
  onDone,
}: {
  record: RecordFull;
  lines: LineClassification[];
  records: DayRecord[];
  categories: Categories;
  onDone: () => void;
}) {
  const [, setSelected] = useSelected();
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(
    phoneSlot(pathname, search, `report:classifier:${record.id}`),
  );
  const byLine = useMemo(
    () => new Map(lines.map((line) => [line.lineId, line] as const)),
    [lines],
  );
  const access = useLineAccess();
  const visibleListings = record.listings.filter((listing) =>
    canViewLine(listing.id, byLine, categories, access),
  );
  const running = extrasRunningTotals(record);
  const visibleExtras = record.extras
    .map((extra, index) => ({ extra, index, running: running[index] ?? record.total }))
    .filter(({ extra }) => canViewLine(extra.id, byLine, categories, access));
  const hiddenListings = record.listings.length - visibleListings.length;
  const hiddenExtras = record.extras.length - visibleExtras.length;
  const stale = lines.some((line) => line.sourceRev !== record.updatedAt);
  const index = records.findIndex((row) => row.id === record.id);
  const previous = incompleteNeighbor(records, record.id, -1);
  const next = incompleteNeighbor(records, record.id, 1);
  const empty = record.listings.length === 0 && record.extras.length === 0;
  const totalLines = visibleListings.length + visibleExtras.length;
  const missing = [
    ...visibleListings.map((line) => line.id),
    ...visibleExtras.map(({ extra }) => extra.id),
  ].filter((id) => byLine.get(id) === undefined).length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 pb-4">
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm font-medium text-muted-foreground tabular-nums">
            Rek. {Math.max(index, 0) + 1}/{records.length}
          </span>
        </div>

        <section className="flex flex-col gap-2 rounded-none border border-border bg-card p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-base font-semibold tabular-nums">
                {formatTime(record.date)} · {rupiah(record.grandTotal, record.fix)}
              </p>
              <p className="text-xs text-muted-foreground">
                Kasir {capitalize(record.cashier)} · {totalLines} item ·{" "}
                {formatDate(record.date, "long")}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-none px-2 py-0.5 text-[11px] font-semibold",
                record.mode === "incoming"
                  ? "bg-sky-100 text-sky-700 dark:bg-sky-900 dark:text-sky-300"
                  : "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300",
              )}
            >
              {record.mode === "incoming" ? "↓ Masuk" : "↑ Keluar"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {missing > 0 ? (
              <span className="rounded-none bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                {missing} belum
              </span>
            ) : (
              <span className="rounded-none bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                Semua terisi
              </span>
            )}
            {stale ? (
              <span className="rounded-none bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                Rekaman berubah
              </span>
            ) : null}
          </div>
        </section>

        {empty ? (
          <p className="rounded-none border border-border bg-card p-4 text-sm text-muted-foreground">
            Rekaman ini tidak punya baris barang maupun biaya, jadi tidak ada yang perlu
            diklasifikasi.
          </p>
        ) : null}

        {record.listings.length > 0 ? (
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium text-muted-foreground">Kategori item</h2>
              <span className="text-xs text-muted-foreground">{visibleListings.length} item</span>
            </div>
            {hiddenListings > 0 ? (
              <p className="text-xs text-muted-foreground">
                {hiddenListings} baris disembunyikan
              </p>
            ) : null}
            <p className="text-[11px] text-muted-foreground">
              Pilih kategori tiap baris agar masuk ke laporan.
            </p>
            {visibleListings.map((listing) => {
              const totals = discountTotals(listing.price, listing.qty, listing.discounts);
              return (
                <div
                  key={listing.id}
                  className="flex flex-col gap-2 rounded-none border border-border bg-card p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">{listing.name}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {listing.price.toLocaleString("id-ID")} × {listing.qty}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {rupiah(roundToFix(listing.price * listing.qty, record.fix), record.fix)}
                    </span>
                  </div>
                  {listing.discounts.map((discount, discountIndex) => (
                    <p
                      key={`${listing.id}-${discount.id}`}
                      className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
                    >
                      <span>{discountLabel(discount)}</span>
                      <span className="tabular-nums">
                        {rupiah(totals[discountIndex] ?? 0, record.fix)}
                      </span>
                    </p>
                  ))}
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">Kategori</span>
                    <PhoneKategoriCell
                      recordId={record.id}
                      recordRev={record.updatedAt}
                      source="listing"
                      lineId={listing.id}
                      category={byLine.get(listing.id)}
                      categories={categories}
                    />
                  </div>
                </div>
              );
            })}
          </section>
        ) : null}

        {record.extras.length > 0 ? (
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium text-muted-foreground">Biaya & potongan</h2>
              <span className="text-xs text-muted-foreground">{visibleExtras.length} biaya</span>
            </div>
            {hiddenExtras > 0 ? (
              <p className="text-xs text-muted-foreground">
                {hiddenExtras} baris disembunyikan
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2 rounded-none border bg-muted/30 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{rupiah(record.subTotal, record.fix)}</span>
            </div>
            {visibleExtras.map(({ extra, running: rowRunning }) => (
              <div key={extra.id} className="flex flex-col gap-2 rounded-none border border-border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{extra.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {extraAmount(extra, record.fix)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {rupiah(rowRunning, record.fix)}
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground">Kategori</span>
                  <PhoneKategoriCell
                    recordId={record.id}
                    recordRev={record.updatedAt}
                    source="extra"
                    lineId={extra.id}
                    category={byLine.get(extra.id)}
                    categories={categories}
                  />
                </div>
              </div>
            ))}
          </section>
        ) : null}

        <div className="flex items-start gap-2 rounded-none bg-primary/5 p-3 text-xs text-muted-foreground">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          <p>Item tanpa kategori masuk ke &ldquo;Lainnya&rdquo;. Perubahan tersimpan otomatis.</p>
        </div>
      </div>

      <div className="shrink-0 border-t bg-background px-4 pt-3 pb-3">
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={previous === null}
              onClick={() => {
                if (previous !== null) setSelected(previous.id);
              }}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
              Sebelumnya
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={next === null}
              onClick={() => {
                if (next !== null) setSelected(next.id);
              }}
            >
              Berikutnya
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <Button type="button" className="min-h-12 w-full" onClick={onDone}>
            Simpan klasifikasi
          </Button>
        </div>
      </div>
    </div>
  );
}

function PhoneKategoriCell({
  recordId,
  recordRev,
  source,
  lineId,
  category,
  categories,
}: {
  recordId: string;
  recordRev: number;
  source: "listing" | "extra";
  lineId: string;
  category: LineClassification | undefined;
  categories: Categories;
}) {
  const setLine = useMutation((categoryId: string) =>
    service.report.set.line({ recordId, source, lineId, categoryId }),
  );
  const createThenSet = useMutation((name: string) =>
    Effect.gen(function* () {
      const added = yield* service.report.add.category(name);
      yield* service.report.set.line({
        recordId,
        source,
        lineId,
        categoryId: added.id,
      });
      return added;
    }),
  );

  const missing = category === undefined;
  const stale = category !== undefined && category.sourceRev !== recordRev;
  const pending = setLine.pending || createThenSet.pending;
  const error = setLine.error ?? createThenSet.error;

  const options = useMemo(() => {
    const list = categories.map((item) => ({ value: item.id, label: item.name }));
    const added = createThenSet.data;
    if (added !== null && !categories.some((item) => item.id === added.id)) {
      list.push({ value: added.id, label: added.name });
    }
    return list;
  }, [categories, createThenSet.data]);

  return (
    <div
      className="flex w-full min-w-0 flex-col gap-0.5"
      data-classification={missing ? "missing" : category.auto ? "guess" : "chosen"}
      data-stale={stale ? "true" : undefined}
    >
      <Combobox
        aria-label="Kategori"
        value={category?.categoryId ?? ""}
        options={options}
        placeholder="Pilih kategori…"
        emptyText="Belum ada kategori"
        disabled={pending}
        className={cn(
          "h-11 w-full text-base",
          missing && "border-dashed border-amber-500/70 text-amber-700",
          !missing && category.auto && "text-muted-foreground",
          !missing && !category.auto && "font-medium text-foreground",
        )}
        onValueChange={(next) => {
          if (!options.some((item) => item.value === next)) return;
          if (next === category?.categoryId && !stale) return;
          void setLine.mutate(next);
        }}
        createLabel={(text) => `Tambahkan kategori: ${text}`}
        onCreate={(text) => void createThenSet.mutate(text)}
      />
      {stale ? (
        <span className="text-[11px] font-semibold text-amber-600">
          Rekaman berubah setelah baris ini diklasifikasi — pilih ulang untuk memastikan.
        </span>
      ) : null}
      {error === null ? null : (
        <p className="text-xs text-destructive" role="alert">
          {error.message}
        </p>
      )}
    </div>
  );
}

export function PhoneDetailSkeleton() {
  return (
    <div
      className="flex flex-col gap-3 px-4 py-3"
      aria-busy="true"
      aria-label="Memuat klasifikasi"
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-11 w-28 rounded-none" />
        <Skeleton className="h-4 w-16" />
      </div>
      <Skeleton className="h-24 w-full rounded-none" />
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex flex-col gap-2 rounded-none border border-border bg-card p-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-11 w-full rounded-none" />
        </div>
      ))}
    </div>
  );
}
