import { useEffect, useRef, useState } from "react";
import Decimal from "decimal.js";
import { Either, Effect } from "effect";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { useMutation, useStream } from "~/components/Loader";
import { useUser } from "~/hooks/use-user";
import { generateId } from "~/lib/random";
import { capitalize } from "~/lib/utils";
import { useDraftId } from "~/pages/cart/use-cart-query";
import { service } from "~/services";
import type { RecordAdjustmentInput } from "~/services/record";
import { ADJUSTMENT_CART_FLAG, type Draft, type DraftExtra } from "~/services/transaction";
import { run } from "~/components/cart/run";
import { rupiah } from "~/components/cart/util-rupiah";
import {
  PhoneCheckoutFooter,
  PhoneConfirmSheet,
} from "~/components/cart/phone/PhoneCheckout";
import {
  PhoneCartTabsBar,
  PhoneTabsSheet,
  type PhoneTabItem,
} from "~/components/cart/phone/PhoneTabs";
import { PhoneNoteRow } from "~/components/cart/phone/PhoneCartInfo";
import { PhoneCurrencyField, PhoneTextField } from "~/components/cart/phone/PhoneFields";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import {
  PhoneModeSwitch,
  PhoneTransactionComplete,
  PhoneTransactionLoading,
  PhoneTransactionMethodFields,
} from "./phone-parts";

/** A tab belongs to this screen when its flag carries the adjustment bit. */
function isAdjustmentTab(draft: Draft): boolean {
  return (draft.flag & ADJUSTMENT_CART_FLAG) !== 0;
}

/** One empty line: what the grid starts with, and what "+" appends. */
function blankLine(): DraftExtra {
  return { id: generateId(), name: "", value: 0, kind: "number", flag: 0 };
}

function isBlankLine(line: DraftExtra): boolean {
  return line.name.trim() === "" && line.value === 0;
}

/** The phone-only Transaksi Manual screen: same tab + save semantics as desktop. */
export default function PhonePage() {
  const [retry, setRetry] = useState(0);
  return <PhoneTransactionStream key={retry} onRetry={() => setRetry((count) => count + 1)} />;
}

function PhoneTransactionStream({ onRetry }: { onRetry: () => void }) {
  const res = useStream(service.transaction.get.changes);

  if (res.type === "init") {
    return (
      <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
        <PhoneTransactionLoading />
      </main>
    );
  }
  if (res.type === "error") {
    return (
      <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3">
          <PhoneErrorState
            title="Gagal memuat transaksi"
            description="Daftar transaksi manual gagal dimuat."
            detail={res.error.message}
            onRetry={onRetry}
            className="mx-0"
          />
        </div>
      </main>
    );
  }
  return <PhoneScreen drafts={res.data.filter(isAdjustmentTab)} />;
}

function PhoneScreen({ drafts }: { drafts: Draft[] }) {
  const user = useUser();
  const cashier = capitalize(user.name);
  const [draftId, setDraftId] = useDraftId();
  const [complete, setComplete] = useState<{ recordId: string; total: Decimal } | null>(null);
  const [tabsOpen, setTabsOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Draft | null>(null);
  const [forceShowLines, setForceShowLines] = useState(false);
  const creating = useRef(false);

  const active = drafts.find((draft) => draft.id === draftId) ?? drafts[0] ?? null;
  const extras = active?.extras ?? [];
  const total = extras.reduce((sum, extra) => sum.add(extra.value), new Decimal(0));
  const totalNumber = total.toNumber();
  const methodId = active?.methods[0]?.methodId ?? null;
  const meaningfulCount = extras.filter((line) => !isBlankLine(line)).length;
  const showLines = meaningfulCount > 0 || forceShowLines;
  const tabTitle = active?.title.trim() === "" || active === null ? "Transaksi Baru" : active.title;

  const { pending, mutate } = useMutation((input: RecordAdjustmentInput) =>
    service.record.add.adjustment(input),
  );

  // This screen always has a tab to type into. It is created once the stream
  // reports none — after a commit deleted the last one, too.
  useEffect(() => {
    if (drafts.length > 0 || creating.current) return;
    creating.current = true;
    void Effect.runPromise(
      Effect.either(service.transaction.add.new("incoming", ADJUSTMENT_CART_FLAG)),
    ).then((result) => {
      creating.current = false;
      if (Either.isLeft(result)) {
        toast.error(result.left.message);
        return;
      }
      setDraftId(result.right);
    });
  }, [drafts.length, setDraftId]);

  // The grid always keeps one line to type into — the same invariant `removeLine`
  // enforces. A cart that arrives with no lines gets its first row here.
  useEffect(() => {
    if (active === null || extras.length > 0) return;
    run(service.transaction.extras.set(active.id, [blankLine()]));
    // `active` is a new object on every stream emission; the id and the row count
    // are what decide whether there is anything to seed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, extras.length]);

  // A `?draft=` that names a tab which is no longer open is repaired, never
  // honoured blindly: the URL must name the tab under the cursor.
  useEffect(() => {
    if (active === null || draftId === active.id) return;
    setDraftId(active.id);
  }, [active, draftId, setDraftId]);

  // The tab strip shows what the tab is for: its first named line.
  const title = extras.find((extra) => extra.name.trim() !== "")?.name.trim() ?? "Transaksi Baru";
  useEffect(() => {
    if (active === null || active.title === title) return;
    run(service.transaction.set.title(active.id, title));
  }, [active, title]);

  // The tab's single payment always equals its total; the row exists so the
  // chosen account survives a tab switch, and it is what `Simpan` reads.
  useEffect(() => {
    if (active === null || methodId === null) return;
    const method = active.methods[0];
    if (method !== undefined && method.value === totalNumber) return;
    run(
      service.transaction.methods.set(active.id, [
        { id: method?.id ?? generateId(), methodId, value: totalNumber },
      ]),
    );
  }, [active, methodId, totalNumber]);

  function setExtras(next: DraftExtra[]) {
    if (active === null) return;
    run(service.transaction.extras.set(active.id, next));
  }

  function addLine() {
    if (active === null) return;
    if (extras.length === 0) {
      setExtras([blankLine()]);
      setForceShowLines(true);
      return;
    }
    if (extras.every(isBlankLine) && !forceShowLines) {
      setForceShowLines(true);
      return;
    }
    setExtras([...extras, blankLine()]);
    setForceShowLines(true);
  }

  function patchLine(id: string, next: Partial<DraftExtra>) {
    setExtras(extras.map((extra) => (extra.id === id ? { ...extra, ...next } : extra)));
  }

  function removeLine(id: string) {
    if (active === null) return;
    // The grid always keeps one line to type into.
    if (extras.length === 1) {
      const only = extras[0];
      if (only !== undefined) setExtras([{ ...only, name: "", value: 0 }]);
      setForceShowLines(false);
      return;
    }
    const next = extras.filter((extra) => extra.id !== id);
    setExtras(next);
    if (next.every(isBlankLine)) setForceShowLines(false);
  }

  function setTransactionName(name: string) {
    if (active === null) return;
    const first = extras[0];
    if (first === undefined) {
      setExtras([{ ...blankLine(), name }]);
      setForceShowLines(true);
      return;
    }
    patchLine(first.id, { name });
    if (name.trim() !== "") setForceShowLines(true);
  }

  function setMethod(nextMethodId: string) {
    if (active === null) return;
    run(
      service.transaction.methods.set(active.id, [
        {
          id: active.methods[0]?.id ?? generateId(),
          methodId: nextMethodId,
          value: totalNumber,
        },
      ]),
    );
  }

  function addTab() {
    void Effect.runPromise(
      Effect.either(service.transaction.add.new("incoming", ADJUSTMENT_CART_FLAG)),
    ).then((result) => {
      if (Either.isLeft(result)) {
        toast.error(result.left.message);
        return;
      }
      setDraftId(result.right);
    });
  }

  function deleteTab(id: string) {
    const index = drafts.findIndex((draft) => draft.id === id);
    const neighbour = drafts[index + 1] ?? drafts[index - 1] ?? null;
    run(service.transaction.delete.byId(id));
    if (neighbour !== null) setDraftId(neighbour.id);
  }

  async function submit() {
    if (active === null || methodId === null) return;
    const result = await mutate({
      mode: active.mode,
      cashier: user.name,
      note: active.note,
      methodId,
      extras: extras.map((extra) => ({ name: extra.name, value: extra.value })),
    });
    if (Either.isLeft(result)) {
      toast.error(result.left.message);
      return;
    }
    setComplete({ recordId: result.right, total });
    // The tab has become a record; its working state is spent.
    run(service.transaction.delete.byId(active.id));
  }

  const tabs: PhoneTabItem[] = drafts.map((draft) => {
    const activeTab = draft.id === active?.id;
    const label = draft.title.trim() === "" ? "Transaksi Baru" : draft.title;
    const count = draft.extras.filter((line) => !isBlankLine(line)).length;
    const tabTotal = draft.extras.reduce((sum, extra) => sum.add(extra.value), new Decimal(0));
    return {
      id: draft.id,
      title: label,
      active: activeTab,
      meta: `${count} baris · ${rupiah(tabTotal, 0)}`,
      subtitle: activeTab ? "Tab aktif" : "Tekan untuk membuka",
    };
  });

  const disabledReason = pending
    ? "Menyimpan transaksi…"
    : methodId === null
      ? "Pilih metode pembayaran."
      : !total.gt(0)
        ? extras.every(isBlankLine)
          ? "Tambah minimal satu baris untuk transaksi."
          : "Total masih Rp0."
        : null;
  const primaryDisabled = !total.gt(0) || methodId === null || pending;

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="shrink-0 px-4 pt-3">
        <PhoneCartTabsBar
          count={drafts.length}
          title={tabTitle}
          loading={active === null}
          onOpenSheet={() => setTabsOpen(true)}
          onCreate={addTab}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3 pb-3">
        {active === null ? (
          <PhoneTransactionLoading />
        ) : (
          <>
            <PhoneModeSwitch
              value={active.mode}
              onChange={(mode) => run(service.transaction.set.mode(active.id, mode))}
            />

            <section aria-label="Detail transaksi" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Detail transaksi</h2>
                <span className="truncate text-xs text-muted-foreground">
                  Kasir · {cashier}
                </span>
              </div>

              <PhoneTextField
                label="Nama transaksi"
                value={extras[0]?.name ?? ""}
                placeholder="Nama transaksi"
                onCommit={setTransactionName}
              />

              <PhoneTransactionMethodFields value={methodId} onChange={setMethod} />

              <PhoneNoteRow
                value={active.note}
                description="Untuk transaksi ini; ikut tersimpan di transaksi."
                onSave={(note) => run(service.transaction.set.note(active.id, note))}
              />
            </section>

            <section aria-label="Baris transaksi" className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h2 className="text-sm font-semibold">Baris transaksi</h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {meaningfulCount} baris
                </span>
              </div>

              {meaningfulCount === 0 && !forceShowLines ? (
                <div className="flex flex-col items-center gap-1 rounded-2xl border border-dashed bg-card px-4 py-6 text-center">
                  <p className="text-sm font-medium">Belum ada baris</p>
                  <p className="text-xs text-muted-foreground">
                    Tambahkan minimal satu baris agar transaksi bisa disimpan.
                  </p>
                </div>
              ) : null}

              {showLines ? (
                <div className="flex flex-col gap-2">
                  {extras.map((line, index) => (
                    <article
                      key={line.id}
                      role="group"
                      aria-label={`Baris transaksi ${index + 1}`}
                      className="flex flex-col gap-3 rounded-2xl border bg-card p-4 text-card-foreground"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold select-none">
                          Baris {index + 1}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 shrink-0 rounded-xl border-destructive/40 px-3 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Hapus baris ${index + 1}`}
                          title="Hapus baris"
                          onClick={() => removeLine(line.id)}
                        >
                          <Trash2 className="size-5" />
                          <span>Hapus</span>
                        </Button>
                      </div>

                      <PhoneTextField
                        label="Nama"
                        value={line.name}
                        placeholder="Nama transaksi"
                        onCommit={(raw) => patchLine(line.id, { name: raw })}
                      />

                      <PhoneCurrencyField
                        label="Nilai"
                        value={line.value}
                        allowNegative
                        placeholder="Rp0"
                        onValueChange={(value) => patchLine(line.id, { value })}
                      />
                    </article>
                  ))}
                </div>
              ) : null}

              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full rounded-xl border-primary text-primary"
                onClick={addLine}
              >
                <Plus className="size-5" />
                Tambah baris
              </Button>
            </section>
          </>
        )}
      </div>

      <PhoneCheckoutFooter
        stacked
        ariaLabel="Simpan transaksi"
        total={total}
        label="Total"
        primaryLabel={pending ? "Menyimpan..." : "Simpan"}
        primaryDisabled={primaryDisabled}
        disabledReason={disabledReason}
        onPrimary={() => void submit()}
      />

      <PhoneTabsSheet
        open={tabsOpen}
        onOpenChange={setTabsOpen}
        items={tabs}
        onSelect={setDraftId}
        onDelete={(id) => {
          const draft = drafts.find((candidate) => candidate.id === id);
          if (draft === undefined) return;
          setTabsOpen(false);
          setPendingDelete(draft);
        }}
        onCreate={addTab}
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
          deleteTab(pendingDelete.id);
          setPendingDelete(null);
        }}
      />

      {complete === null ? null : (
        <PhoneTransactionComplete
          recordId={complete.recordId}
          total={complete.total}
          onClose={() => setComplete(null)}
        />
      )}
    </main>
  );
}
