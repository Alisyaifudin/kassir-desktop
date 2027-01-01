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
import { memo, useState } from "react";
import { Trash2 } from "lucide-react";
import { TextError } from "~/components/TextError";
import { Spinner } from "~/components/Spinner";
import { useMutation } from "~/components/Loader";
import { service } from "~/services";
import { Either } from "effect";

export const DeleteBtn = memo(function DeleteBtn({
  id,
  name,
  value,
}: {
  id: string;
  name: string;
  value: string;
}) {
  const [open, setOpen] = useState(false);
  const { error, pending, mutate } = useMutation(service.social.delete.byId);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // The row wraps this dialog in its own form; a delete must not submit it.
    e.stopPropagation();
    const result = await mutate(id);
    if (Either.isRight(result)) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        asChild
        className="size-9 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
      >
        <DialogTrigger aria-label={`Hapus kontak ${name}`} title="Hapus kontak">
          <Trash2 className="size-5" />
        </DialogTrigger>
      </Button>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl">Hapus Kontak</DialogTitle>
          <DialogDescription>
            Kontak ini dihapus dari daftar dan struk transaksi.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-xl border bg-background p-3 text-sm">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Nama Kontak</span>
              <span className="break-words font-medium">{name}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Isian Kontak</span>
              <span className="break-all font-medium">{value}</span>
            </div>
          </div>
          <TextError>{error?.message}</TextError>
          <DialogFooter className="gap-2 sm:gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Batal
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive" disabled={pending}>
              Hapus
              <Spinner when={pending} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
