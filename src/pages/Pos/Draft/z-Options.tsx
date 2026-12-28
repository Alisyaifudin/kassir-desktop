import { useRef, useState } from "react";
import { ArrowLeft, Clock, SlidersHorizontal } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Textarea } from "~/components/ui/textarea";
import { Skeleton } from "~/components/ui/skeleton";
import { DateTime } from "~/components/DateTime";
import { epochFromPlain, formatDate, formatTime, getDayName, plainFromEpoch } from "~/lib/date";
import { service } from "~/services";
import type { Draft } from "~/services/transaction";
import { run } from "~/components/cart/run";
import { PaymentTime } from "~/components/cart/z-PaymentTime";
import { Customer } from "./z-Customer";
import { Precision } from "~/components/cart/z-Precision";
import { FlipMode } from "~/components/cart/z-FlipMode";

type OptionsView = "main" | "time";

/**
 * The sale's optional details — precision, customer, payment time, note — behind
 * one small button at the top of the grand-total panel, so they stay out of the
 * settle strip until the operator asks for them.
 *
 * The form is a compact stack of sections. Activating a manual payment time
 * swaps the dialog to the picker view instead of growing the form with a wheel:
 * the picker has its own back button (and Escape returns to the form before it
 * closes the dialog), and the chosen time is stored on the draft as it changes.
 *
 * "Waktu pembayaran" is the only one that changes what `Bayar` writes; it is
 * the shared `PaymentTime` control, so the sale and the purchase settle their
 * records the same way.
 *
 * The dialog's footer also hides the way out of a sale that was never one: the
 * cart becomes a purchase and moves to Restock (`FlipMode`).
 */
export function Options({ draft, onStore }: { draft: Draft | null; onStore: () => void }) {
  const disabled = draft === null;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<OptionsView>("main");
  const [revealed, setRevealed] = useState(false);
  // The wall for a backdated pick is the moment the dialog opened, shared by the
  // summary and the picker view since the picker unmounts the summary.
  const openedAt = useRef(Date.now());

  function changeOpen(next: boolean) {
    if (next) {
      openedAt.current = Date.now();
      setView("main");
      setRevealed(false);
    }
    setOpen(next);
  }

  function openTimePicker() {
    setRevealed(false);
    setView("time");
  }

  function closeTimePicker() {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    setView("main");
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <Button
        asChild
        variant="ghost"
        size="icon"
        disabled={disabled}
        aria-label="Opsi transaksi"
        title="Opsi transaksi"
      >
        <DialogTrigger type="button">
          <SlidersHorizontal className="size-5" />
        </DialogTrigger>
      </Button>
      <DialogContent
        className="flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0"
        onEscapeKeyDown={(event) => {
          if (view === "time") {
            event.preventDefault();
            closeTimePicker();
          }
        }}
        onInteractOutside={(event) => {
          const target = event.target;
          if (target instanceof Element && target.closest("[data-combobox-list]") !== null) {
            event.preventDefault();
          }
        }}
      >
        <DialogDescription className="sr-only">
          {view === "main"
            ? "Pengaturan tambahan untuk transaksi yang sedang disusun."
            : "Pilih tanggal dan jam transaksi dicatat."}
        </DialogDescription>
        {view === "main" ? (
          <MainView
            draft={draft}
            openedAt={openedAt.current}
            onStore={onStore}
            onOpenTime={openTimePicker}
          />
        ) : (
          <TimeView
            draft={draft}
            openedAt={openedAt.current}
            revealed={revealed}
            onReveal={() => setRevealed(true)}
            onBack={closeTimePicker}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MainView({
  draft,
  openedAt,
  onStore,
  onOpenTime,
}: {
  draft: Draft | null;
  openedAt: number;
  onStore: () => void;
  onOpenTime: () => void;
}) {
  const disabled = draft === null;
  return (
    <>
      <DialogHeader className="border-b px-6 py-5 pr-12">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <SlidersHorizontal className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle className="text-2xl">Opsi transaksi</DialogTitle>
            <p className="text-sm text-muted-foreground">
              Pengaturan tambahan untuk transaksi yang sedang disusun.
            </p>
          </div>
        </div>
      </DialogHeader>

      <div className="scroll-gutter flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        {draft === null ? (
          <OptionsSkeleton />
        ) : (
          <>
            <PaymentTime
              draft={draft}
              openedAt={openedAt}
              variant="dialog"
              onEditTime={onOpenTime}
            />

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <Customer draft={draft} />
              <Precision draft={draft} layout="stacked" />
            </div>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted-foreground select-none">
                Catatan
              </span>
              <Textarea
                rows={3}
                value={draft.note}
                placeholder="Catatan penjualan..."
                onChange={(event) =>
                  run(service.transaction.set.note(draft.id, event.currentTarget.value))
                }
              />
            </label>
          </>
        )}
      </div>

      <DialogFooter className="flex gap-2 border-t bg-muted/30 px-6 py-4 sm:flex-row sm:justify-between">
        {draft === null ? <span /> : <FlipMode draft={draft} />}
        <DialogClose asChild>
          <Button variant="secondary" type="button" onClick={onStore} disabled={disabled}>
            Simpan keranjang
          </Button>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

function TimeView({
  draft,
  openedAt,
  revealed,
  onReveal,
  onBack,
}: {
  draft: Draft | null;
  openedAt: number;
  revealed: boolean;
  onReveal: () => void;
  onBack: () => void;
}) {
  const paidAt = draft?.paidAt ?? openedAt;
  return (
    <>
      <DialogHeader className="border-b px-6 py-5 pr-12">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
            onClick={onBack}
          >
            <ArrowLeft className="size-5" />
            Kembali
          </Button>
        </div>
        <div className="mt-3 flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Clock className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle className="text-base">Waktu pembayaran</DialogTitle>
            <p className="text-sm text-muted-foreground">
              Pilih tanggal dan jam transaksi dicatat.
            </p>
          </div>
        </div>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col items-center gap-5 overflow-y-auto px-6 py-6">
        {draft === null ? (
          <OptionsSkeleton />
        ) : (
          <>
            <div className="flex w-full flex-col items-start gap-0.5 text-left">
              <span className="text-xs text-muted-foreground">Waktu terpilih</span>
              <span className="text-sm font-semibold tabular-nums">
                {getDayName(paidAt)}, {formatDate(paidAt, "long")} · {formatTime(paidAt, "long")}
              </span>
            </div>

            <DateTime
              value={plainFromEpoch(paidAt)}
              max={plainFromEpoch(openedAt)}
              showError={revealed}
              onBlur={onReveal}
              onChange={(value) =>
                run(service.transaction.set.paidAt(draft.id, epochFromPlain(value)))
              }
            />

            <p className="max-w-md text-center text-sm text-muted-foreground">
              Waktu setelah sekarang akan dibatasi saat pembayaran disimpan.
            </p>
          </>
        )}
      </div>
    </>
  );
}

/** The dialog's fields while the draft is still being read. */
function OptionsSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Memuat opsi">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-5 w-56" />
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  );
}
