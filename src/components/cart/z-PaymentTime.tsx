import { useRef, useState } from "react";
import { CalendarDays, ChevronRight } from "lucide-react";
import { Checkbox } from "~/components/ui/checkbox";
import { DateTime } from "~/components/DateTime";
import { epochFromPlain, formatDate, formatTime, plainFromEpoch } from "~/lib/date";
import { service } from "~/services";
import type { Draft } from "~/services/transaction";
import { run } from "~/components/cart/run";
import { cn } from "~/lib/utils";

/**
 * When this record is settled. `saat ini` (checked, and the normal case) leaves
 * `paid_at` to `submit`; turning it off stores a picked time on the draft and
 * settles the record there instead. The pick lives on the draft
 * (`tx_record_paid_at`), not in this control, because `Bayar` is a different
 * panel — closing the dialog or collapsing the accordion must not lose it.
 *
 * The control is mounted only where it can be seen (the Pos dialog's content,
 * the purchase payment stage's accordion), so its mount moment is the moment the
 * operator opened it: that doubles as the picker's first reading *and* its wall
 * (`max`), which is what makes a time backdatable. The wall does not clamp — a
 * reading past it is picked like any other — and the picker only speaks once the
 * field is left, since this control has no Simpan of its own; `submit` clamps to
 * `Date.now()` on top of that, so a post-dated pick can never be written.
 *
 * A credit record stores no `paid_at` at all, so the pick is ignored when the
 * purchase is settled as credit — the checkbox stays available because which
 * button is pressed later is not this control's to know.
 *
 * `variant="dialog"` leaves the wheel out of the options summary and instead
 * opens the picker view through `onEditTime`; the Pos dialog draws the full
 * picker on its own page so the form stays compact.
 */
export function PaymentTime({
  draft,
  className,
  openedAt: openedAtProp,
  variant = "inline",
  onEditTime,
}: {
  draft: Draft;
  className?: string;
  /** The moment the enclosing editor opened; defaults to this control's mount. */
  openedAt?: number;
  /** `dialog` shows a summary and asks `onEditTime` to open the picker view. */
  variant?: "inline" | "dialog";
  onEditTime?: () => void;
}) {
  const mountedAt = useRef(Date.now());
  const openedAt = openedAtProp ?? mountedAt.current;
  // Nothing here submits: `Bayar` is on the panel this control feeds. Leaving the
  // field is the commit it can see, so that is when the wall speaks — not while
  // the operator is still scrolling through it.
  const [revealed, setRevealed] = useState(false);
  const id = `paid-now-${draft.id}`;

  function toggleNow(checked: boolean) {
    run(
      service.transaction.set.paidAt(
        draft.id,
        checked ? null : openedAt,
      ),
    );
    if (!checked) onEditTime?.();
  }

  if (variant === "dialog") {
    return (
      <div className={cn("flex flex-col gap-3", className)}>
        <span className="text-sm font-medium text-muted-foreground select-none">
          Waktu pembayaran
        </span>
        <div className="flex items-start gap-3">
          <Checkbox
            id={id}
            checked={draft.paidAt === null}
            onCheckedChange={(checked) => toggleNow(checked === true)}
            className="mt-0.5"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <label htmlFor={id} className="text-base font-medium select-none">
              Saat ini
            </label>
            <span className="text-sm text-muted-foreground">
              Gunakan waktu ketika transaksi dibayar.
            </span>
          </div>
        </div>
        {draft.paidAt === null ? null : (
          <button
            type="button"
            onClick={() => onEditTime?.()}
            className="group flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <CalendarDays className="size-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground select-none">
                  Waktu manual
                </span>
                <span className="truncate text-base tabular-nums">
                  {formatDate(draft.paidAt, "long")} · {formatTime(draft.paidAt, "short")}
                </span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-0.5 text-sm font-medium text-primary">
              Ubah
              <ChevronRight className="size-5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground select-none">Waktu pembayaran:</span>
        <Checkbox
          id={id}
          checked={draft.paidAt === null}
          onCheckedChange={(checked) => toggleNow(checked === true)}
        />
        <label htmlFor={id} className="text-sm select-none">
          saat ini
        </label>
      </div>
      {draft.paidAt === null ? null : (
        <div className="flex w-full justify-center">
          <DateTime
            value={plainFromEpoch(draft.paidAt)}
            max={plainFromEpoch(openedAt)}
            showError={revealed}
            onBlur={() => setRevealed(true)}
            onChange={(value) =>
              run(service.transaction.set.paidAt(draft.id, epochFromPlain(value)))
            }
          />
        </div>
      )}
    </div>
  );
}
