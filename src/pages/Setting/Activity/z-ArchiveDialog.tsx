import type { Dispatch } from "react";
import { Spinner } from "~/components/Spinner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { cn } from "~/lib/utils";
import type { ArchiveDialogAction, ArchiveDialogState } from "./util-archive";
import { dateInputOf } from "./util-filter";

export function ArchiveDialog({
  state,
  dispatch,
  onConfirm,
  now,
}: {
  state: ArchiveDialogState;
  dispatch: Dispatch<ArchiveDialogAction>;
  onConfirm: () => void;
  now: number;
}) {
  const messageIsNotice = state.message !== null && state.message.startsWith("Tidak ada");

  return (
    <Dialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open && !state.submitting) dispatch({ type: "close" });
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl">Arsipkan aktivitas</DialogTitle>
          <DialogDescription>
            Pilih aktivitas yang akan dipindahkan ke berkas arsip terpisah.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <p
            role="note"
            className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-400"
          >
            Baris yang diarsipkan dihapus dari aplikasi dan disimpan permanen di dalam file
            .sqlite yang kamu pilih. Riwayat arsip tetap tercatat di halaman ini.
          </p>

          <RadioGroup
            value={state.mode}
            onValueChange={(value) =>
              dispatch({ type: "mode", mode: value === "through" ? "through" : "all" })
            }
            aria-label="Cakupan arsip"
            className="gap-3"
          >
            <div className="flex items-start gap-3 rounded-lg border p-3">
              <RadioGroupItem value="all" id="archive-mode-all" className="mt-0.5" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <label htmlFor="archive-mode-all" className="text-base font-medium">
                  Semua aktivitas
                </label>
                <p className="text-sm text-muted-foreground">
                  Seluruh aktivitas sampai saat ini diarsipkan.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <div className="flex items-start gap-3">
                <RadioGroupItem value="through" id="archive-mode-through" className="mt-0.5" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <label htmlFor="archive-mode-through" className="text-base font-medium">
                    Sampai tanggal
                  </label>
                  <p className="text-sm text-muted-foreground">
                    Arsipkan aktivitas sampai akhir hari yang dipilih.
                  </p>
                </div>
              </div>
              {state.mode === "through" ? (
                <div className="flex flex-col gap-1.5 pl-7">
                  <label htmlFor="archive-date" className="text-sm font-medium">
                    Tanggal akhir
                  </label>
                  <Input
                    id="archive-date"
                    type="date"
                    value={state.date}
                    max={dateInputOf(now)}
                    onChange={(event) =>
                      dispatch({ type: "date", date: event.currentTarget.value })
                    }
                    className="w-44"
                  />
                </div>
              ) : null}
            </div>
          </RadioGroup>

          {state.message !== null ? (
            <p
              role={messageIsNotice ? "status" : "alert"}
              className={cn(
                "text-sm",
                messageIsNotice ? "text-muted-foreground" : "text-destructive",
              )}
            >
              {state.message}
            </p>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => dispatch({ type: "close" })}
            disabled={state.submitting}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={state.submitting}
          >
            Arsipkan <Spinner when={state.submitting} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
