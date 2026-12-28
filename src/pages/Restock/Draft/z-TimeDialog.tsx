import { useRef, useState } from "react";
import { Clock } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { DateTime } from "~/components/DateTime";
import { epochFromPlain, formatDate, formatTime, getDayName, plainFromEpoch } from "~/lib/date";
import { service } from "~/services";
import type { Draft } from "~/services/transaction";
import { run } from "~/components/cart/run";

/**
 * The manual payment-time picker, moved off the payment form and into its own
 * dialog. The wheel writes straight to the draft as it moves, so closing the
 * dialog keeps the chosen instant.
 */
export function TimeDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const openedAt = useRef(Date.now());
  const paidAt = draft.paidAt ?? openedAt.current;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-5 pr-12">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Clock className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="text-2xl">Waktu pembayaran</DialogTitle>
              <DialogDescription className="text-sm">
                Pilih tanggal dan jam transaksi dicatat.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col items-center gap-5 overflow-y-auto px-6 py-6">
          <div className="flex w-full flex-col items-start gap-0.5 text-left">
            <span className="text-xs text-muted-foreground">Waktu terpilih</span>
            <span className="text-sm font-semibold tabular-nums">
              {getDayName(paidAt)}, {formatDate(paidAt, "long")} · {formatTime(paidAt, "long")}
            </span>
          </div>

          <DateTime
            value={plainFromEpoch(paidAt)}
            max={plainFromEpoch(openedAt.current)}
            showError={revealed}
            onBlur={() => setRevealed(true)}
            onChange={(value) =>
              run(service.transaction.set.paidAt(draft.id, epochFromPlain(value)))
            }
          />

          <p className="max-w-md text-center text-sm text-muted-foreground">
            Waktu setelah sekarang akan dibatasi saat pembayaran disimpan.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
