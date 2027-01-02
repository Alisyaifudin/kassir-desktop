import { useMemo, useState } from "react";
import { ExternalLink, Pencil, ReceiptText, Trash2 } from "lucide-react";
import { useDelayedFlag } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { useCan } from "~/hooks/use-user";
import { useLineAccess } from "~/hooks/use-line-access";
import { canViewLine, linesById } from "~/lib/record-lines";
import { MODE_NAMES } from "~/lib/constants";
import { formatDate, formatTime } from "~/lib/date";
import {
  discountLabel,
  discountTotals,
} from "~/lib/record-discounts";
import { extraAmount, rupiah } from "~/lib/record-money";
import { capitalize, cn } from "~/lib/utils";
import { PhoneCalendar } from "~/phone/ui/PhoneCalendar";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { service } from "~/services";
import type { RecordFull, RecordListing } from "~/services/record";
import type { LineClassification, ReportCategory } from "~/services/report";
import { roundToFix } from "~/services/record/round";
import { Link, useBack, useLocation } from "~/services/route/react";
import { useSetPhoneBack, useSetPhoneTitle } from "~/phone/ui/PhoneTitle";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { lineSources, pageData, recordSource } from "../Item/data";
import { usePrint } from "../Item/z-Receipt/use-print";
import { usePrintReceipt } from "../Item/z-Receipt/use-print-receipt";
import { publicMethodLabel } from "../Item/z-Receipt/format-method";
import { useTab } from "../Item/use-tab";
import { methodLabel } from "../method-filter";
import { useChangeCreditAt } from "../Item/z-Detail/use-change-credit-at";
import { useChangePaidAt } from "../Item/z-Detail/use-change-paid-at";
import { useToDraft } from "../z-Detail/use-to-draft";
import {
  CopyRecordIdButton,
  PhoneDebtSheet,
  PhoneDeleteRecordSheet,
  PhoneEditSheet,
  PhoneLineCapitalSheet,
  PhonePaymentSheet,
} from "./RecordItemSheets";

export function PhoneRecordItemPage({
  recordId,
  onBack,
}: {
  recordId: string;
  onBack?: () => void;
}) {
  const sources = useMemo(
    () => ({
      record: recordSource(recordId),
      ...lineSources(recordId),
      info: service.info.changes,
      socials: service.social.get.changes,
    }),
    [recordId],
  );

  return (
    <pageData.Provider sources={sources} deps={[recordId]}>
      <ItemScreen onBack={onBack} />
    </pageData.Provider>
  );
}

function ItemScreen({ onBack }: { onBack?: () => void }) {
  const [tab, setTab] = useTab();
  const busy = useDelayedFlag(pageData.useStatus("record") === "refreshing");
  const refresh = pageData.useRefresh();
  const routeBack = useBack("/records");
  const handleBack = onBack ?? routeBack;
  useSetPhoneTitle("Detail Transaksi");
  useSetPhoneBack(handleBack);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div
        role="tablist"
        aria-label="Tampilan catatan"
        className="grid w-full shrink-0 grid-cols-2 border-b border-border"
      >
        {(
          [
            { value: "detail", label: "Detail" },
            { value: "receipt", label: "Resi" },
          ] as const
        ).map((item, index) => {
          const active = tab === item.value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.value)}
              className={cn(
                "relative flex min-h-11 items-center justify-center border-b-[3px] px-1 text-xs leading-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active
                  ? "border-foreground font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
              {index === 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 right-0 h-4 w-px -translate-y-1/2 bg-border"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          busy && "pointer-events-none opacity-50",
        )}
      >
        <pageData.Gate
          keys={["record", "lines", "categories"]}
          pulse={<ItemLoading />}
          error={(error) => (
            <PhoneErrorState
              title="Catatan bermasalah"
              description="Detail transaksi gagal dimuat."
              detail={error.message}
              onRetry={() => refresh("record", "lines", "categories")}
            />
          )}
        >
          {({ record, lines, categories }) =>
            record === null ? (
              <PhoneEmptyState
                icon={<ReceiptText className="size-6" />}
                title="Catatan tidak ditemukan"
                description="Catatan ini mungkin sudah dihapus atau tautannya tidak lagi berlaku."
              />
            ) : tab === "detail" ? (
              <PhoneDetailTab
                key={record.id}
                record={record}
                lines={lines}
                categories={categories}
                onDeleted={onBack}
              />
            ) : (
              <PhoneReceiptTab record={record} lines={lines} categories={categories} />
            )
          }
        </pageData.Gate>
      </div>
    </div>
  );
}

function PhoneDetailTab({
  record,
  lines,
  categories,
  onDeleted,
}: {
  record: RecordFull;
  lines: readonly LineClassification[];
  categories: readonly ReportCategory[];
  onDeleted?: () => void;
}) {
  const can = useCan();
  const access = useLineAccess();
  const byLine = useMemo(() => linesById(lines), [lines]);
  const visibleListings = record.listings.filter((listing) =>
    canViewLine(listing.id, byLine, categories, access),
  );
  const visibleExtras = record.extras.filter((extra) =>
    canViewLine(extra.id, byLine, categories, access),
  );
  const hiddenListings = record.listings.length - visibleListings.length;
  const hiddenExtras = record.extras.length - visibleExtras.length;
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `record:${record.id}:detail`));
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [debtOpen, setDebtOpen] = useState(false);
  const [capitalListing, setCapitalListing] = useState<RecordListing | null>(null);
  const draft = useToDraft(record.id, record.mode);
  const copyable = record.listings.length > 0;
  const showCapital = record.mode === "outcoming" || can("record.cost.view");
  const storedMethods = record.methods.filter((method) => method.pay !== 0);
  const empty = record.listings.length === 0 && record.extras.length === 0;

  const customer = record.customer.name.trim();
  const supplier = record.supplier.name.trim();
  const note = record.note.trim();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <section className="flex flex-col gap-2 px-3 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-all text-xs text-muted-foreground">No. {record.id}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                Rp{record.grandTotal.toLocaleString("id-ID")}
              </p>
            </div>
            <CopyRecordIdButton id={record.id} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-none bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              {MODE_NAMES[record.mode]}
            </span>
            {record.isCredit ? (
              <span className="rounded-none bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                Kredit
              </span>
            ) : (
              <span className="rounded-none bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Lunas
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Kasir {capitalize(record.cashier)} · {formatDate(record.createdAt, "long")}{" "}
            {formatTime(record.createdAt, "short")}
          </p>
          {storedMethods.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {storedMethods.map((method) => (
                <span
                  key={method.id}
                  className="inline-flex items-center gap-1 rounded-none bg-muted px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      method.kind === "cash" ? "bg-emerald-500" : "bg-primary",
                    )}
                  />
                  {methodLabel(method)}{" "}
                  <span className="font-medium text-foreground">
                    {method.pay.toLocaleString("id-ID")}
                  </span>
                </span>
              ))}
            </div>
          ) : record.isCredit ? (
            <span className="w-fit rounded-none bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
              Belum dibayar
            </span>
          ) : null}
        </section>

        {empty ? (
          <p className="border-t border-border px-3 py-3 text-sm text-muted-foreground">
            Catatan ini tidak punya barang maupun biaya.
          </p>
        ) : null}

        {record.listings.length > 0 ? (
          <section className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Barang</h3>
              <span className="text-xs text-muted-foreground">
                {visibleListings.length} item
              </span>
            </div>
            {hiddenListings > 0 ? (
              <p className="text-xs text-muted-foreground">
                {hiddenListings} baris disembunyikan
              </p>
            ) : null}
            <ul className="flex flex-col divide-y divide-border">
              {visibleListings.map((listing) => (
                <ListingCard
                  key={listing.id}
                  record={record}
                  listing={listing}
                  showCapital={showCapital}
                  canEditCapital={can("record.edit")}
                  onEditCapital={() => setCapitalListing(listing)}
                />
              ))}
            </ul>
          </section>
        ) : null}

        {record.extras.length > 0 ? (
          <section className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Biaya &amp; potongan</h3>
              <span className="text-xs text-muted-foreground">
                {visibleExtras.length} biaya
              </span>
            </div>
            {hiddenExtras > 0 ? (
              <p className="text-xs text-muted-foreground">
                {hiddenExtras} baris disembunyikan
              </p>
            ) : null}
            <dl className="flex flex-col divide-y divide-border text-sm">
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="shrink-0 tabular-nums">{rupiah(record.subTotal, record.fix)}</dd>
              </div>
              {visibleExtras.map((extra) => (
                <div key={extra.id} className="flex items-center justify-between gap-3 py-2">
                  <dt className="min-w-0 break-words">{extra.name}</dt>
                  <dd className="shrink-0 text-right tabular-nums">
                    {extraAmount(extra, record.fix)}
                  </dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 py-2 font-semibold">
                <dt>Total</dt>
                <dd className="shrink-0 tabular-nums">{rupiah(record.total, record.fix)}</dd>
              </div>
            </dl>
          </section>
        ) : null}

        {customer !== "" || supplier !== "" || note !== "" ? (
          <section className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
            <h3 className="text-sm font-semibold">Pihak &amp; catatan</h3>
            <dl className="flex flex-col divide-y divide-border text-sm">
              {customer !== "" ? (
                <div className="flex gap-2 py-2 first:pt-0 last:pb-0">
                  <dt className="w-24 shrink-0 text-muted-foreground">Pelanggan</dt>
                  <dd className="min-w-0 break-words">
                    {customer}
                    {record.customer.phone.trim() === "" ? null : (
                      <span className="text-muted-foreground"> ({record.customer.phone})</span>
                    )}
                  </dd>
                </div>
              ) : null}
              {supplier !== "" ? (
                <div className="flex gap-2 py-2 first:pt-0 last:pb-0">
                  <dt className="w-24 shrink-0 text-muted-foreground">Pemasok</dt>
                  <dd className="min-w-0 break-words">{supplier}</dd>
                </div>
              ) : null}
              {note !== "" ? (
                <div className="flex gap-2 py-2 first:pt-0 last:pb-0">
                  <dt className="w-24 shrink-0 text-muted-foreground">Catatan</dt>
                  <dd className="min-w-0 whitespace-pre-line break-words">{note}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}

        <section className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Pembayaran</h3>
            {!record.isCredit && can("record.edit") ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Sunting pembayaran"
                className="size-10 shrink-0 rounded-none p-0 text-muted-foreground"
                onClick={() => setPaymentOpen(true)}
              >
                <Pencil className="size-4" />
              </Button>
            ) : null}
          </div>
          <dl className="flex flex-col divide-y divide-border text-sm">
            {record.rounding !== 0 ? (
              <>
                <MoneyLine label="Total" value={rupiah(record.total, record.fix)} />
                <MoneyLine
                  label="Pembulatan"
                  value={rupiah(record.rounding, record.fix)}
                />
                <MoneyLine
                  label="Total Keseluruhan"
                  value={rupiah(record.grandTotal, record.fix)}
                  strong
                />
              </>
            ) : (
              <MoneyLine
                label="Total"
                value={rupiah(record.grandTotal, record.fix)}
                strong
              />
            )}
            {record.isCredit ? (
              <MoneyLine label="Kredit" value="Belum dibayar" danger />
            ) : (
              <>
                {storedMethods.map((method) => (
                  <MoneyLine
                    key={method.id}
                    label={methodLabel(method)}
                    value={rupiah(method.pay, record.fix)}
                  />
                ))}
                {storedMethods.length > 1 ? (
                  <MoneyLine
                    label="Total Pembayaran"
                    value={rupiah(record.pay, record.fix)}
                  />
                ) : null}
                {record.change !== 0 ? (
                  <MoneyLine
                    label="Kembalian"
                    value={rupiah(record.change, record.fix)}
                    strong
                  />
                ) : null}
              </>
            )}
          </dl>
        </section>

        {can("record.edit") && (record.paidAt !== null || record.creditAt !== null) ? (
          <PhoneDateCorrections record={record} />
        ) : null}

        <section className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
          <h3 className="text-sm font-semibold">Aksi</h3>
          <div className="flex flex-col gap-2">
            {record.isCredit && can("record.settle") ? (
              <Button
                type="button"
                className="min-h-11 w-full rounded-none border border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={() => setDebtOpen(true)}
              >
                Bayar Kredit
              </Button>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              {can("record.edit") ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 h-11 rounded-none border border-border px-2 text-xs"
                  onClick={() => setEditOpen(true)}
                >
                  <Pencil className="size-4" />
                  Edit
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-11 h-11 rounded-none border border-border px-2 text-xs"
                disabled={draft.loading || !copyable}
                title={copyable ? undefined : "Catatan tanpa barang tidak bisa dijadikan transaksi"}
                onClick={() => void draft.copy()}
              >
                Jadikan Transaksi <Spinner when={draft.loading} />
              </Button>
            </div>
            <TextError>{draft.error}</TextError>
            {can("record.delete") ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 h-11 w-full rounded-none border border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="size-4" />
                Hapus catatan
              </Button>
            ) : null}
          </div>
        </section>
      </div>

      {paymentOpen ? (
        <PhonePaymentSheet
          record={record}
          onOpenChange={(open) => {
            if (!open) setPaymentOpen(false);
          }}
        />
      ) : null}
      {debtOpen ? (
        <PhoneDebtSheet
          recordId={record.id}
          grandTotal={record.grandTotal}
          open={debtOpen}
          onOpenChange={setDebtOpen}
        />
      ) : null}
      {editOpen ? (
        <PhoneEditSheet
          record={record}
          open={editOpen}
          onOpenChange={(open) => {
            if (!open) setEditOpen(false);
          }}
        />
      ) : null}
      {deleteOpen ? (
        <PhoneDeleteRecordSheet
          recordId={record.id}
          open={deleteOpen}
          onOpenChange={(open) => {
            if (!open) setDeleteOpen(false);
          }}
          onDeleted={onDeleted}
        />
      ) : null}
      {capitalListing !== null ? (
        <PhoneLineCapitalSheet
          record={record}
          listing={capitalListing}
          onOpenChange={(open) => {
            if (!open) setCapitalListing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ListingCard({
  record,
  listing,
  showCapital,
  canEditCapital,
  onEditCapital,
}: {
  record: RecordFull;
  listing: RecordListing;
  showCapital: boolean;
  canEditCapital: boolean;
  onEditCapital: () => void;
}) {
  const totals = discountTotals(listing.price, listing.qty, listing.discounts);
  const num = (value: number) => roundToFix(value, record.fix).toLocaleString("id-ID");
  return (
    <li className="flex min-w-0 flex-col gap-1 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-1">
          <span className="min-w-0 break-words text-sm font-medium">{listing.name}</span>
          {listing.productId !== null ? (
            <Link
              to={`/products/${listing.productId}`}
              behavior="push"
              aria-label={`Buka produk ${listing.name}`}
              className="flex size-10 shrink-0 items-center justify-center rounded-none text-muted-foreground hover:bg-accent"
            >
              <ExternalLink className="size-4" />
            </Link>
          ) : null}
        </div>
        <span className="shrink-0 text-sm font-semibold tabular-nums">
          {num(listing.price * listing.qty)}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {num(listing.price)} × {listing.qty}
        </span>
        {showCapital ? (
          <span className="inline-flex items-center gap-1 tabular-nums">
            · Modal {num(listing.capital)}
            {canEditCapital ? (
              <button
                type="button"
                aria-label={`Ubah modal tercatat ${listing.name}`}
                className="flex size-10 items-center justify-center rounded-none text-muted-foreground hover:bg-accent"
                onClick={onEditCapital}
              >
                <Pencil className="size-4" />
              </button>
            ) : null}
          </span>
        ) : null}
      </div>
      {listing.discounts.length > 0 ? (
        <ul className="flex flex-col gap-0.5 pl-2 text-xs">
          {listing.discounts.map((discount, index) => (
            <li key={discount.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words text-muted-foreground">
                {discountLabel(discount)}
              </span>
              <span className="shrink-0 tabular-nums">
                (-{num(discount.eff)}) · {num(totals[index] ?? 0)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function MoneyLine({
  label,
  value,
  strong = false,
  danger = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <dt className="min-w-0 break-words text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "shrink-0 tabular-nums",
          strong && "font-semibold",
          danger && "font-semibold text-destructive",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function PhoneDateCorrections({ record }: { record: RecordFull }) {
  const paid = useChangePaidAt(record.id);
  const credit = useChangeCreditAt(record.id);
  return (
    <section className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
      <h3 className="text-sm font-semibold">Koreksi waktu</h3>
      {record.paidAt !== null ? (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-muted-foreground">Dibayar</span>
          <PhoneCalendar
            time={record.paidAt}
            setTime={(next) => void paid.change(next)}
            granularity="instant"
            className="min-h-11 h-11 w-full justify-between rounded-none border border-border bg-background px-2"
          >
            <span className="min-w-0 truncate text-sm tabular-nums">
              {formatTime(record.paidAt, "short")} · {formatDate(record.paidAt, "long")}
            </span>
          </PhoneCalendar>
          <TextError>{paid.error}</TextError>
        </div>
      ) : null}
      {record.creditAt !== null ? (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-muted-foreground">Kredit dibuka</span>
          <PhoneCalendar
            time={record.creditAt}
            setTime={(next) => void credit.change(next)}
            granularity="instant"
            className="min-h-11 h-11 w-full justify-between rounded-none border border-border bg-background px-2"
          >
            <span className="min-w-0 truncate text-sm tabular-nums">
              {formatTime(record.creditAt, "short")} · {formatDate(record.creditAt, "long")}
            </span>
          </PhoneCalendar>
          <TextError>{credit.error}</TextError>
        </div>
      ) : null}
    </section>
  );
}

function PhoneReceiptTab({
  record,
  lines,
  categories,
}: {
  record: RecordFull;
  lines: readonly LineClassification[];
  categories: readonly ReportCategory[];
}) {
  const access = useLineAccess();
  const byLine = useMemo(() => linesById(lines), [lines]);
  const visibleListings = record.listings.filter((listing) =>
    canViewLine(listing.id, byLine, categories, access),
  );
  const visibleExtras = record.extras.filter((extra) =>
    canViewLine(extra.id, byLine, categories, access),
  );
  const hiddenLines =
    record.listings.length + record.extras.length - visibleListings.length - visibleExtras.length;
  const visibleRecord = { ...record, listings: visibleListings, extras: visibleExtras };
  const [printRef] = usePrint();
  const { loading, error, print } = usePrintReceipt(visibleRecord);
  const refresh = pageData.useRefresh();
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `record:${record.id}:receipt`));

  return (
    <pageData.Gate
      keys={["info", "socials"]}
      pulse={<ReceiptLoading />}
      error={(failure) => (
        <PhoneErrorState
          title="Resi bermasalah"
          description="Identitas toko atau kontak gagal dimuat."
          detail={failure.message}
          onRetry={() => refresh("info", "socials")}
        />
      )}
    >
      {({ info, socials }) => {
        if (record.listings.length === 0 && record.extras.length === 0) {
          return (
            <PhoneEmptyState
              icon={<ReceiptText className="size-6" />}
              title="Resi kosong"
              description="Catatan ini tidak punya barang maupun biaya untuk dicetak."
            />
          );
        }
        const headers = info.header === "" ? [] : info.header.split("\n");
        const footers = info.footer === "" ? [] : info.footer.split("\n");
        const totalQty = visibleListings.reduce((sum, item) => sum + item.qty, 0);
        const num = (value: number) => roundToFix(value, record.fix).toLocaleString("id-ID");
        const methods = record.methods.filter((method) => method.pay !== 0);
        const methodText = methods.map(publicMethodLabel).join(", ");
        const phone = "xxxxxxx" + record.customer.phone.slice(-5, -1);

        return (
          <div className="flex min-h-0 flex-1 flex-col">
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
              <div className="mx-auto flex w-full max-w-[358px] flex-col rounded-none border border-border bg-card p-3">
                <div id="print-container" className="flex min-w-0 flex-col gap-2 text-[13px]">
                  <div className="flex flex-col">
                    <h2 className="text-center text-base font-bold">{info.owner}</h2>
                    {headers.map((text, index) => (
                      <p key={index} className="text-center">
                        {text}
                      </p>
                    ))}
                    <p>{info.address}</p>
                    <p className="break-all">No: {record.id}</p>
                    {info.showCashier ? (
                      <div className="flex justify-between gap-2">
                        <p>Kasir: {capitalize(record.cashier)}</p>
                        <p className="shrink-0 tabular-nums">
                          {formatDate(record.date, "short").replaceAll("-", "/")},{" "}
                          {formatTime(record.date)}
                        </p>
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <p className="tabular-nums">
                          {formatDate(record.date, "short").replaceAll("-", "/")},{" "}
                          {formatTime(record.date)}
                        </p>
                      </div>
                    )}
                  </div>
                  <hr className="border-t-2 border-dashed border-current opacity-60" />
                  {hiddenLines > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {hiddenLines} baris disembunyikan
                    </p>
                  ) : null}
                  {visibleListings.map((item) => (
                    <div key={item.id} className="flex flex-col">
                      <p className="break-words">{item.name}</p>
                      <div className="flex justify-between gap-2">
                        <div className="flex gap-1">
                          <p className="tabular-nums">{num(item.price)}</p>
                          <p>×</p>
                          <p className="tabular-nums">{item.qty}</p>
                        </div>
                        <p className="tabular-nums">{num(item.total)}</p>
                      </div>
                      {item.discounts.length > 0 ? (
                        <div className="flex flex-col">
                          {item.discounts.map((discount) => (
                            <div
                              key={discount.id}
                              className="flex items-center justify-between gap-2"
                            >
                              <p>
                                {discount.kind === "number"
                                  ? ""
                                  : discount.kind === "percent"
                                    ? `(Diskon ${discount.value}%)`
                                    : `(Diskon ${discount.value}pcs)`}
                              </p>
                              <p className="tabular-nums">(-{num(discount.eff)})</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                  <hr className="border-t-2 border-dashed border-current opacity-60" />

                  <div className="flex flex-col gap-0.5">
                    {record.subTotal !== record.grandTotal &&
                    record.listings.length > 0 ? (
                      <p className="text-end tabular-nums">{rupiah(record.subTotal, record.fix)}</p>
                    ) : null}
                    {visibleExtras.map((extra) => {
                      const sign = extra.eff > 0 ? "" : "-";
                      return (
                        <div
                          key={extra.id}
                          className="flex items-center justify-between gap-3"
                        >
                          <p className="min-w-0 break-words">
                            {extra.name}
                            {extra.kind === "percent" ? ` ${extra.value}%` : ""}
                          </p>
                          <p className="shrink-0 tabular-nums">
                            {sign}
                            {rupiah(Math.abs(extra.eff), record.fix)}
                          </p>
                        </div>
                      );
                    })}
                    {record.extras.length > 0 ? (
                      <>
                        <hr className="border-t-2 border-dashed border-current opacity-60" />
                        {record.total !== record.grandTotal ? (
                          <p className="text-end tabular-nums">
                            {rupiah(record.total, record.fix)}
                          </p>
                        ) : null}
                      </>
                    ) : null}
                    {record.rounding !== 0 ? (
                      <div className="flex items-center justify-between gap-3">
                        <p>Pembulatan</p>
                        <p className="tabular-nums">{rupiah(record.rounding, record.fix)}</p>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between gap-3">
                      <p>Total</p>
                      <p className="tabular-nums">{rupiah(record.grandTotal, record.fix)}</p>
                    </div>
                    <hr className="border-t-2 border-dashed border-current opacity-60" />
                    {record.isCredit ? (
                      <div className="flex items-center justify-between gap-3">
                        <p>Kredit</p>
                        <p>Belum dibayar</p>
                      </div>
                    ) : (
                      <>
                        {methods.length > 1 ? (
                          <div className="flex flex-col gap-0.5 text-xs leading-tight">
                            {methods.map((method) => (
                              <div
                                key={method.id}
                                className="flex items-center justify-between gap-3"
                              >
                                <p className="receipt-detail min-w-0 break-words text-muted-foreground">
                                  {publicMethodLabel(method)}
                                </p>
                                <p className="receipt-detail shrink-0 tabular-nums text-muted-foreground">
                                  {rupiah(method.pay, record.fix)}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <div className="flex items-center justify-between gap-3">
                          <p>Pembayaran</p>
                          <p className="tabular-nums">{rupiah(record.pay, record.fix)}</p>
                        </div>
                        {record.change !== 0 ? (
                          <div className="flex items-center justify-between gap-3">
                            <p>Kembalian</p>
                            <p className="tabular-nums">{rupiah(record.change, record.fix)}</p>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>

                  <div className="mt-1 flex flex-col gap-0.5">
                    <div className="flex justify-between gap-2">
                      <p>
                        {record.listings.length} Jenis/{totalQty} pcs
                      </p>
                      <p className="min-w-0 break-words text-right">{methodText}</p>
                    </div>
                    {supplierTrim(record) !== "" ? (
                      <p>Pemasok: {supplierTrim(record)}</p>
                    ) : null}
                    {record.customer.name !== "" && record.customer.phone !== "" ? (
                      <p>
                        Pelanggan: {record.customer.name} ({phone})
                      </p>
                    ) : null}
                    <div className="flex flex-col items-center">
                      {footers.map((text, index) => (
                        <p key={index} className="text-center">
                          {text}
                        </p>
                      ))}
                    </div>
                    <div>
                      {socials.map((social) => (
                        <p key={social.id}>
                          {social.name}: {social.value}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 border-t-2 border-foreground bg-background px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
              <TextError className="mb-2">{error}</TextError>
              <Button
                ref={printRef}
                type="button"
                className="min-h-11 h-11 w-full rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90"
                disabled={loading}
                onClick={() => void print()}
              >
                Cetak struk <Spinner when={loading} />
              </Button>
            </div>
          </div>
        );
      }}
    </pageData.Gate>
  );
}

function supplierTrim(record: RecordFull): string {
  return record.supplier.name.trim();
}

function ItemLoading() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy="true" aria-label="Memuat catatan">
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="flex flex-col gap-2 px-3 py-3">
          <Skeleton className="h-3 w-32 rounded-none" />
          <Skeleton className="h-7 w-36 rounded-none" />
          <Skeleton className="h-4 w-48 rounded-none" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20 rounded-none" />
            <Skeleton className="h-5 w-20 rounded-none" />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t-2 border-foreground px-3 py-3">
          <Skeleton className="h-4 w-20 rounded-none" />
          <Skeleton className="h-10 w-full rounded-none border border-border" />
          <Skeleton className="h-10 w-full rounded-none border border-border" />
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t-2 border-foreground px-3 py-2">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-3 w-16 rounded-none" />
          <Skeleton className="h-5 w-28 rounded-none" />
        </div>
        <Skeleton className="h-10 w-24 rounded-none" />
      </div>
    </div>
  );
}

function ReceiptLoading() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy="true" aria-label="Memuat resi">
      <div className="min-h-0 flex-1 space-y-2 px-3 py-3">
        <div className="mx-auto w-full max-w-[358px] rounded-none border border-border bg-card p-3">
          <Skeleton className="mx-auto h-4 w-40" />
          <Skeleton className="mx-auto mt-2 h-3 w-28" />
          <Skeleton className="mt-4 h-px w-full" />
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="mt-2 flex justify-between gap-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
          <Skeleton className="mt-4 h-10 w-full" />
        </div>
      </div>
      <div className="shrink-0 border-t-2 border-foreground px-3 py-2">
        <Skeleton className="h-11 w-full rounded-none" />
      </div>
    </div>
  );
}
