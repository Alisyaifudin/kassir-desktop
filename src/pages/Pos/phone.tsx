import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Skeleton } from "~/components/ui/skeleton";
import { Button } from "~/components/ui/button";
import { useUser } from "~/hooks/use-user";
import { capitalize } from "~/lib/utils";
import {
  isEmptyTransaction,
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
import { paidMethods } from "~/components/cart/paid-methods";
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
  PhoneCustomerField,
  PhoneFlipModeButton,
  PhoneInfoAccordion,
  PhoneNoteRow,
  PhonePaymentTimeField,
  PhonePrecisionField,
} from "~/components/cart/phone/PhoneCartInfo";
import { PhoneCartComplete } from "~/components/cart/phone/PhoneComplete";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";

const PHONE_STAGES = ["listing", "extra", "payment"] as const;
type PhoneStage = (typeof PHONE_STAGES)[number];

const STAGE_LABELS: Record<PhoneStage, string> = {
  listing: "Barang",
  extra: "Tambahan",
  payment: "Pembayaran",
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

/** The phone-only Toko/POS screen: same data and cart semantics as desktop. */
export default function PhonePage() {
  const { stage, setStage, draftId, setDraftId } = useCartQuery(PHONE_STAGES);

  const sources = useMemo(
    () => ({
      drafts: service.transaction.get.changes,
      methods: service.method.get.catalogChanges,
      customers: service.customer.get.changes,
      extras: service.extra.get.changes,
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
  const extrasRes = pageData.use("extras");
  const methodsRes = pageData.use("methods");
  const customersRes = pageData.use("customers");
  const refresh = pageData.useRefresh();
  const drafts = draftsRes.type === "success" ? draftsRes.data : [];
  const ready = draftsRes.type === "success" && draftsRes.refetching !== true;

  const cart = useCartScreen<PhoneStage>({
    mode: "incoming",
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
  const extrasPresets = useMemo(
    () =>
      (extrasRes.type === "success" ? extrasRes.data : []).map(
        ({ id, name, kind, value, flag }) => ({ id, name, kind, value, flag }),
      ),
    [extrasRes],
  );

  const grand =
    active === null
      ? null
      : roundMoney(
          transactionGrandTotal(purchaseTotal(extras, linesSubtotal(lines)), active.rounding),
          active.fix,
        );
  const change =
    active === null || grand === null
      ? new Decimal(0)
      : roundMoney(paidTotal(active.methods), active.fix).minus(grand);
  const paidValue =
    active === null ? new Decimal(0) : roundMoney(paidTotal(active.methods), active.fix);
  const empty = isEmptyTransaction("incoming", lines, extras);

  const { submitDraft } = useSubmitCart({
    activeId: active?.id ?? null,
    blocked: complete !== null || submitting || hardIssue,
    ready: () => !empty && grand !== null && grand.gt(0) && !change.isNegative(),
    setSubmitting: cart.setSubmitting,
    setComplete,
    build: (recordId) => ({
      recordId,
      total: grand ?? new Decimal(0),
      change,
      fix: active?.fix ?? 0,
      methods: paid,
    }),
  });

  const customers = customersRes.type === "success" ? customersRes.data : [];
  const customerLabel =
    active === null
      ? ""
      : active.customerId !== null
        ? (customers.find((customer) => customer.id === active.customerId)?.name ?? "Pelanggan")
        : active.customerName.trim();
  const customerSummary = customerLabel === "" ? "belum diisi" : customerLabel;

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
    cart.startError !== null || draftsRes.type === "error" ? (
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
          description="Daftar transaksi gagal dimuat."
          detail={draftsRes.error.message}
          onRetry={() => refresh("drafts")}
        />
      ) : null
    ) : null;

  const nextInvalidReason = (nextStage: PhoneStage): string | null => {
    if (active === null) return "Memuat transaksi…";
    if (submitting) return "Menyimpan transaksi…";
    if (hardIssue) return "Perbaiki baris yang ditandai.";
    if (empty) {
      return nextStage === "extra"
        ? "Tambahkan barang terlebih dahulu."
        : "Tambahkan barang atau biaya tambahan terlebih dahulu.";
    }
    return null;
  };

  const paymentDisabled =
    active === null ||
    hardIssue ||
    submitting ||
    empty ||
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
          : empty
            ? "Tambahkan barang atau biaya tambahan terlebih dahulu."
            : grand === null || !grand.gt(0)
              ? "Total transaksi masih Rp0."
              : null;

  const prevStage: PhoneStage | null =
    stage === "payment" || stage === "extra" ? "listing" : null;
  const nextStage: PhoneStage | null =
    stage === "listing" || stage === "extra" ? "payment" : null;
  const primaryDisabled = stage === "payment" ? paymentDisabled : nextInvalidReason(nextStage ?? "extra") !== null;
  const primaryReason =
    stage === "payment" ? paymentReason : nextInvalidReason(nextStage ?? "extra");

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
            mode="sale"
            lines={lines}
            issues={cart.issues}
            fix={active?.fix ?? 0}
            loading={draftsRes.type === "init" || !cart.opened}
            onChange={cart.setLines}
            onPickCombo={addCombo}
          />
        ) : stage === "extra" ? (
          <PhoneExtrasStage
            mode="sale"
            extras={extras}
            subtotal={linesSubtotal(lines)}
            fix={active?.fix ?? 0}
            presets={extrasPresets}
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
                    summary={`Kasir ${cashier} · Pelanggan ${customerSummary}`}
                  >
                    <PhonePrecisionField draft={active} />
                    <PhoneCustomerField
                      draft={active}
                      customers={customers}
                      errorMessage={
                        customersRes.type === "error"
                          ? "Daftar pelanggan gagal dimuat; pelanggan tetap bisa diketik sebagai pelanggan baru."
                          : null
                      }
                    />
                    <PhonePaymentTimeField draft={active} />
                    <PhoneNoteRow
                      compact
                      value={active.note}
                      description="Catatan penjualan ini; ikut tercetak di struk."
                      onSave={(note) =>
                        run(service.transaction.set.note(active.id, note))
                      }
                    />
                    <PhoneFlipModeButton draft={active} />
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 min-h-9 w-full rounded-none border border-border text-xs"
                      onClick={cart.storeCart}
                    >
                      Simpan keranjang
                    </Button>
                  </PhoneInfoAccordion>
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
        ariaLabel="Langkah transaksi"
        total={grand}
        fix={active?.fix ?? 0}
        primaryLabel={stage === "payment" ? "Bayar" : "Lanjut"}
        primaryDisabled={primaryDisabled}
        disabledReason={primaryReason}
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
        description={`Tab "${pendingDelete?.title.trim() || "Transaksi Baru"}" beserta barisnya akan dihapus dari perangkat. Tindakan ini tidak bisa dibatalkan.`}
        confirmLabel="Hapus"
        onConfirm={() => {
          if (pendingDelete === null) return;
          run(service.transaction.delete.byId(pendingDelete.id));
          setPendingDelete(null);
        }}
      />

      {complete === null ? null : (
        <PhoneCartComplete
          mode="sale"
          recordId={complete.recordId}
          total={complete.total}
          change={complete.change}
          fix={complete.fix}
          methods={complete.methods}
          onRestoreStart={cart.restore.onStart}
          onRestoreEnd={cart.restore.onEnd}
          onRestored={cart.restore.onRestored}
          onClose={() => setComplete(null)}
        />
      )}
    </main>
  );
}
