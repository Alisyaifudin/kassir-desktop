import { NotepadText } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Textarea } from "~/components/ui/textarea";
import { service } from "~/services";
import type { Draft } from "~/services/transaction";
import { run } from "~/components/cart/run";

/**
 * A free-text note carried onto the record — "titip nota ke Bu Sari". Optional,
 * so it lives behind a trigger and writes straight to the draft.
 */
export function Note({ draft }: { draft: Draft }) {
  return (
    <Dialog>
      <Button asChild variant="outline" className="h-9 w-fit max-w-full justify-start px-3 font-normal">
        <DialogTrigger type="button" title="Catatan">
          <NotepadText className="size-5 shrink-0" />
          <span className="min-w-0 truncate">
            {draft.note.trim() === "" ? "Tambah catatan" : draft.note}
          </span>
        </DialogTrigger>
      </Button>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">Catatan</DialogTitle>
        </DialogHeader>
        <DialogDescription>Catatan untuk transaksi ini; ikut tercetak di struk.</DialogDescription>
        <Textarea
          rows={5}
          value={draft.note}
          placeholder="Catatan pembelian..."
          onChange={(event) => run(service.transaction.set.note(draft.id, event.currentTarget.value))}
        />
      </DialogContent>
    </Dialog>
  );
}
