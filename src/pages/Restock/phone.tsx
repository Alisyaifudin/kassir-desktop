import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Skeleton } from "~/components/ui/skeleton";
import { useUser } from "~/hooks/use-user";
import { capitalize } from "~/lib/utils";
import {
  linesSubtotal,
  paidTotal,
  purchaseTotal,
  roundMoney,
  transactionGrandTotal,
} from "~/lib/purchase";
import { pageData } from "./data";
import { service } from "~/services";
import type { Draft as DraftModel } from "~/services/transaction";
import { STORED_FLAG } from "~/services/transaction";
import { useAddCombo } from "~/pages/cart/use-add-combo";
import { useCartQuery } from "~/pages/cart/use-cart-query";
import { useCartScreen } from "~/components/cart/use-cart-screen";
import { useSubmitCart } from "~/components/cart/use-submit-cart";
import { paidMethods, type PaidMethod } from "~/components/cart/paid-methods";
import { run } from "~/components/cart/run";
import { rupiah } from "~/components/cart/util-rupiah";
import {
  PhoneCheckoutFooter,
  PhoneConfirmSheet,
  PhonePaymentSummary,
  PhoneStageNav,
} from "~/components/cart/phone/PhoneCheckout";
import {
  PhoneCartTabsBar,
  PhoneTabsSheet,
  type PhoneTabItem,
} from "~/components/cart/phone/PhoneTabs";
import { PhoneListingStage } from "~/components/cart/phone/PhoneListingStage";
import { PhoneExtrasStage } from "~/components/cart/phone/PhoneExtrasStage";
import { PhonePaymentFields } from "~/components/cart/phone/PhoneMethodFields";
import {
  PhoneFlipModeButton,
  PhoneImagesField,
  PhoneInfoAccordion,
  PhoneKreditButton,
  PhoneNoteRow,
  PhonePaymentTimeField,
  PhonePrecisionField,
  PhoneSupplierField,
} from "~/components/cart/phone/PhoneCartInfo";
import { PhoneCartComplete } from "~/components/cart/phone/PhoneComplete";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";

const PHONE_STAGES = ["listing", "extras", "payment"] as const;
type PhoneStage = (typeof PHONE_STAGES)[number];

const STAGE_LABELS: Record<PhoneStage, string> = {
  listing: "Barang",
  extras: "Tambahan",
  payment: "Pembayaran",
};

type CreditComplete = {
  recordId: string;
  total: Decimal;
  change: Decimal;
  fix: number;
  methods: PaidMethod[];
  credit: boolean;
};

function draftGrand(draft: DraftModel): Decimal {
  return roundMoney(
    transactionGrandTotal(
      purchaseTotal(draft.extras, linesSubtotal(draft.listings)),
      draft.rounding,
    ),
    draft.fix,
  );
}

/** The phone-only Stok/Restock screen: same data and cart semantics as desktop. */
export default function PhonePage() {
  const { stage, setStage, draftId, setDraftId } = useCartQuery(PHONE_STAGES);

  const sources = useMemo(
    () => ({
      drafts: service.transaction.get.changes,
      methods: service.method.get.catalogChanges,
      suppliers: service.supplier.get.changes,
    }),
    [],
  );

  return (
    <pageData.Provider sources={sources}>
      <PhoneScreen
        stage={stage}
        onStage={setStage}
        draftId={draftId}
        onDraft={setDraftId}
      />
    </pageData.Provider>
  );
}

function PhoneScreen({
  stage,
  onStage,
  draftId,
  onDraft,
}: {
  stage: PhoneStage;
  onStage: (stage: PhoneStage) => void;
  draftId: string | null;
  onDraft: (id: string | null) => void;
}) {
  const user = useUser();
  const cashier = capitalize(user.name);
  const [tabsOpen, setTabsOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DraftModel | null>(null);

  const draftsRes = pageData.use("drafts");
  const methodsRes = pageData.use("methods");
  const suppliersRes = pageData.use("suppliers");
  const refresh = pageData.useRefresh();
  const drafts = draftsRes.type === "success" ? draftsRes.data : [];
  const ready = draftsRes.type === "success" && draftsRes.refetching !== true;

  const cart = useCartScreen<PhoneStage, CreditComplete>({
    mode: "outcoming",
    drafts,
    ready,
    firstStage: "listing",
    onStage,
    draftId,
    onDraft,
  });
  const { active, lines, extras, hardIssue, submitting, complete, setComplete } = cart;
  const addCombo = useAddCombo(active?.id ?? null);

  const paid = paidMethods(
    active?.methods ?? [],
    methodsRes.type === "success" ? methodsRes.data.methods : [],
  );

  const total = purchaseTotal(extras, linesSubtotal(lines));
  const grand =
    active === null ? null : roundMoney(transactionGrandTotal(total, active.rounding), active.fix);
  const creditGrand = active === null ? null : roundMoney(total, active.fix);
  const change =
    active === null || grand === null
      ? new Decimal(0)
      : roundMoney(paidTotal(active.methods), active.fix).minus(grand);
  const paidValue =
    active === null ? new Decimal(0) : roundMoney(paidTotal(active.methods), active.fix);
  // A purchase moves stock, so it needs at least one line with quantity.
  const hasGoods = lines.some((line) => line.qty > 0);

  const { submit, submitDraft } = useSubmitCart<CreditComplete>({
    activeId: active?.id ?? null,
    blocked: complete !== null || submitting || hardIssue,
    ready: (credit) =>
      (credit ? creditGrand !== null && creditGrand.gt(0) : grand !== null && grand.gt(0)) &&
      (credit || !change.isNegative()),
    setSubmitting: cart.setSubmitting,
    setComplete,
    build: (recordId, credit) => ({
      recordId,
      total: (credit ? creditGrand : grand) ?? new Decimal(0),
      change,
      fix: active?.fix ?? 0,
      methods: paid,
      credit,
    }),
  });

  const suppliers = suppliersRes.type === "success" ? suppliersRes.data : [];
  const supplierLabel =
    active === null
      ? ""
      : active.supplierId !== null
        ? (suppliers.find((supplier) => supplier.id === active.supplierId)?.name ?? "Pemasok")
        : active.supplierName.trim();
  const supplierSummary = supplierLabel === "" ? "belum dipilih" : supplierLabel;

  const { pathname, search } = useLocation();
  const paymentScrollRef = usePhoneScroll(phoneSlot(pathname, search, "payment"));

  const tabs: PhoneTabItem[] = cart.tabs.map((draft, index) => {
    const stored = (draft.flag & STORED_FLAG) !== 0;
    const titleText = stored
      ? `Transaksi tersimpan ${index + 1}`
      : draft.title.trim() === ""
        ? "Transaksi Baru"
        : draft.title;
    const activeTab = draft.id === active?.id;
    return {
      id: draft.id,
      title: titleText,
      active: activeTab,
      meta: `${draft.listings.length} barang · ${rupiah(draftGrand(draft), draft.fix)}`,
      subtitle: stored
        ? "Keranjang tersimpan"
        : activeTab
          ? "Keranjang aktif"
          : "Tekan untuk membuka",
    };
  });

  const fatal =
    cart.startError !== null ? (
      <PhoneErrorState
        title="Tidak bisa memulai transaksi"
        description="Transaksi belum bisa dibuat. Coba lagi."
        detail={cart.startError}
        onRetry={cart.retryStart}
      />
    ) : draftsRes.type === "error" ? (
      <PhoneErrorState
        title="Gagal memuat transaksi"
        description="Daftar pembelian gagal dimuat."
        detail={draftsRes.error.message}
        onRetry={() => refresh("drafts")}
      />
    ) : null;

  const nextInvalidReason = (): string | null => {
    if (active === null) return "Memuat transaksi…";
    if (submitting) return "Menyimpan transaksi…";
    if (hardIssue) return "Perbaiki baris yang ditandai.";
    if (!hasGoods) return "Tambahkan barang terlebih dahulu.";
    return null;
  };

  const paymentDisabled =
    active === null ||
    hardIssue ||
    submitting ||
    !hasGoods ||
    grand === null ||
    !grand.gt(0) ||
    change.isNegative();
  const paymentReason =
    active === null
      ? "Memuat transaksi…"
      : submitting
        ? "Menyimpan transaksi…"
        : hardIssue
          ? "Perbaiki baris yang ditandai."
          : !hasGoods
            ? "Tambahkan barang terlebih dahulu."
            : grand === null || !grand.gt(0)
              ? "Total pembelian masih Rp0."
              : null;

  const prevStage: PhoneStage | null =
    stage === "payment" ? "extras" : stage === "extras" ? "listing" : null;
  const nextStage: PhoneStage | null =
    stage === "listing" ? "extras" : stage === "extras" ? "payment" : null;
  const nextReason = stage === "payment" ? paymentReason : nextInvalidReason();
  const primaryDisabled = stage === "payment" ? paymentDisabled : nextReason !== null;

  const creditDisabled = hardIssue || creditGrand === null || !creditGrand.gt(0);

  const methodsError =
    methodsRes.type === "error" ? (
      <PhoneErrorState
        title="Metode gagal dimuat"
        description="Daftar metode pembayaran gagal dimuat."
        detail={methodsRes.error.message}
        onRetry={() => refresh("methods")}
        className="mx-0"
      />
    ) : null;

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="flex shrink-0 flex-col">
        <PhoneCartTabsBar
          count={cart.tabs.length}
          title={
            active === null
              ? "Transaksi Baru"
              : active.title.trim() === ""
                ? "Transaksi Baru"
                : active.title
          }
          loading={draftsRes.type === "init" || !cart.opened}
          compact
          onOpenSheet={() => setTabsOpen(true)}
        />
        <PhoneStageNav
          stages={PHONE_STAGES}
          value={stage}
          labels={STAGE_LABELS}
          onChange={onStage}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {fatal !== null ? (
          <div className="min-h-0 flex-1 overflow-y-auto pb-1">{fatal}</div>
        ) : stage === "listing" ? (
          <PhoneListingStage
            mode="purchase"
            lines={lines}
            issues={cart.issues}
            fix={active?.fix ?? 0}
            loading={draftsRes.type === "init" || !cart.opened}
            onChange={cart.setLines}
            onPickCombo={addCombo}
          />
        ) : stage === "extras" ? (
          <PhoneExtrasStage
            mode="purchase"
            extras={extras}
            subtotal={linesSubtotal(lines)}
            fix={active?.fix ?? 0}
            onChange={cart.setExtras}
          />
        ) : (
          <div ref={paymentScrollRef} className="min-h-0 flex-1 overflow-y-auto pb-1">
            <div className="flex flex-col gap-2">
              {active === null ? (
                <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat pembayaran">
                  <Skeleton className="h-10 w-full rounded-none" />
                  <Skeleton className="h-40 w-full rounded-none" />
                  <Skeleton className="h-14 w-full rounded-none" />
                </div>
              ) : (
                <>
                  <PhoneInfoAccordion
                    summary={`Kasir ${cashier} · Pemasok ${supplierSummary}`}
                  >
                    <PhoneSupplierField
                      draft={active}
                      suppliers={suppliers}
                      errorMessage={
                        suppliersRes.type === "error"
                          ? "Daftar pemasok gagal dimuat; pemasok tetap bisa diketik sebagai pemasok baru."
                          : null
                      }
                    />
                    <PhoneNoteRow
                      compact
                      value={active.note}
                      description="Catatan pembelian ini; ikut tercetak di struk."
                      onSave={(note) =>
                        run(service.transaction.set.note(active.id, note))
                      }
                    />
                    <PhonePrecisionField draft={active} />
                    <PhonePaymentTimeField draft={active} />
                    <PhoneImagesField draft={active} />
                    <PhoneFlipModeButton draft={active} />
                  </PhoneInfoAccordion>
                  <PhoneKreditButton
                    onCredit={() => submit(true)}
                    disabled={creditDisabled || submissionsBlocked(complete, submitting)}
                  />
                  {methodsError}
                  <PhonePaymentFields
                    draft={active}
                    catalog={methodsRes.type === "success" ? methodsRes.data : null}
                  />
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {stage === "payment" && active !== null ? (
        <PhonePaymentSummary
          paid={paidValue}
          change={change}
          fix={active.fix}
          helper={
            change.isNegative()
              ? "Jumlah bayar kurang dari total."
              : "Isi jumlah bayar dan pilih sumber dana untuk membayar."
          }
        />
      ) : null}

      <PhoneCheckoutFooter
        compact
        ariaLabel="Langkah pembelian"
        total={grand}
        fix={active?.fix ?? 0}
        primaryLabel={stage === "payment" ? "Bayar" : "Berikutnya"}
        primaryDisabled={primaryDisabled}
        disabledReason={nextReason}
        onBack={prevStage === null ? undefined : () => onStage(prevStage)}
        onPrimary={() => {
          if (primaryDisabled) return;
          if (stage === "payment") {
            submitDraft();
            return;
          }
          if (nextStage !== null) onStage(nextStage);
        }}
      />

      <PhoneTabsSheet
        compact
        open={tabsOpen}
        onOpenChange={setTabsOpen}
        items={tabs}
        onSelect={cart.openDraft}
        onDelete={(id) => {
          const draft = cart.tabs.find((candidate) => candidate.id === id);
          if (draft === undefined) return;
          setTabsOpen(false);
          setPendingDelete(draft);
        }}
        onCreate={cart.startNew}
      />

      <PhoneConfirmSheet
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
            setTabsOpen(true);
          }
        }}
        title="Hapus transaksi?"
        description={`Tab "${pendingDelete?.title.trim() || "Transaksi Baru"}" beserta gambarnya akan dihapus dari perangkat. Tindakan ini tidak bisa dibatalkan.`}
        confirmLabel="Hapus"
        onConfirm={() => {
          if (pendingDelete === null) return;
          run(service.transaction.delete.byId(pendingDelete.id));
          setPendingDelete(null);
        }}
      />

      {complete === null ? null : (
        <PhoneCartComplete
          mode="purchase"
          recordId={complete.recordId}
          total={complete.total}
          change={complete.change}
          fix={complete.fix}
          methods={complete.methods}
          credit={complete.credit}
          onRestoreStart={cart.restore.onStart}
          onRestoreEnd={cart.restore.onEnd}
          onRestored={cart.restore.onRestored}
          onClose={() => {
            setComplete(null);
            onStage("listing");
            cart.focusSearchNow();
          }}
        />
      )}
    </main>
  );
}

function submissionsBlocked(
  complete: CreditComplete | null,
  submitting: boolean,
): boolean {
  return complete !== null || submitting;
}
