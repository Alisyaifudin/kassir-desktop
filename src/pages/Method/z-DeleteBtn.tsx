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
import { Either } from "effect";
import { TextError } from "~/components/TextError";
import { Spinner } from "~/components/Spinner";
import { useMutation } from "~/components/Loader";
import { service } from "~/services";

export const DeleteBtn = memo(function DeleteBtn({ name, id }: { name: string; id: string }) {
  const [open, setOpen] = useState(false);
  const { error, pending, mutate } = useMutation(service.method.delete.byId);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // The row wraps this dialog in its own form; a delete must not submit it.
    e.stopPropagation();
    const result = await mutate(id);
    if (Either.isRight(result)) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(open) => setOpen(open)}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        asChild
        className="size-9 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
      >
        <DialogTrigger aria-label={`Hapus metode ${name}`} title="Hapus metode">
          <Trash2 className="size-5" />
        </DialogTrigger>
      </Button>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl">Hapus metode?</DialogTitle>
          <DialogDescription>
            Metode <span className="font-medium text-foreground">{name}</span> akan dihapus dari
            daftar pembayaran. Catatan lama yang memakainya tetap aman.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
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
