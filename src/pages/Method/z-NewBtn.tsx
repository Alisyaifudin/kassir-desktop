import { Plus, Wallet } from "lucide-react";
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
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { memo, useState } from "react";
import { TextError } from "~/components/TextError";
import { Spinner } from "~/components/Spinner";
import { METHOD_NAMES } from "~/lib/constants";
import { useMethod } from "./use-method";
import { useNew } from "./use-new";

export const NewBtn = memo(function NewBtn() {
  const [open, setOpen] = useState(false);
  const [kind] = useMethod();
  const { handleSubmit, error, loading, internal, publicName } = useNew(() => setOpen(false));
  const empty = internal.value.trim() === "";

  return (
    <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
      <Button asChild>
        <DialogTrigger>
          <Plus className="size-5" />
          Tambah metode
        </DialogTrigger>
      </Button>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Wallet className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="text-2xl">Tambah metode pembayaran</DialogTitle>
              <DialogDescription>
                Beri nama internal untuk kasir dan nama publik untuk pelanggan.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Jenis</span>
            <Badge variant="secondary">{METHOD_NAMES[kind]}</Badge>
          </div>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="flex items-center justify-between gap-2 text-sm font-medium">
              Nama internal
              <span className="text-xs font-normal text-muted-foreground">
                Dipakai di kasir & struk
              </span>
            </span>
            <Input
              name="internalName"
              placeholder="mis. BNI"
              value={internal.value}
              onChange={(e) => internal.set(e.currentTarget.value)}
              autoFocus
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="flex items-center justify-between gap-2 text-sm font-medium">
              Nama publik
              <span className="text-xs font-normal text-muted-foreground">
                Tampil untuk pelanggan
              </span>
            </span>
            <Input
              name="publicName"
              placeholder="Kosongkan bila sama dengan nama internal"
              value={publicName.value}
              onChange={(e) => publicName.set(e.currentTarget.value)}
            />
          </label>
          <TextError>{error}</TextError>
          <DialogFooter className="gap-2 sm:gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={loading}>
                Batal
              </Button>
            </DialogClose>
            <Button type="submit" disabled={loading || empty}>
              Tambah
              <Spinner when={loading} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
