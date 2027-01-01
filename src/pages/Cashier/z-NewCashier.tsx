import { memo, useState } from "react";
import { Plus, UserPlus } from "lucide-react";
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
import { Button } from "~/components/ui/button";
import { TextError } from "~/components/TextError";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/Spinner";
import { useNewCashier } from "./use-new-cashier";
import { FieldError } from "~/components/ui/field";
import { Badge } from "~/components/ui/badge";

export const NewCashier = memo(function NewCashier() {
  const [open, setOpen] = useState(false);
  const { error, form } = useNewCashier(() => setOpen(false));

  return (
    <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
      <Button asChild>
        <DialogTrigger>
          Tambah Kasir
          <Plus className="size-5" aria-hidden="true" />
        </DialogTrigger>
      </Button>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <UserPlus className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="text-2xl">Tambah Kasir</DialogTitle>
              <DialogDescription>
                Kasir baru yang bisa dipilih saat login.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            form.handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <form.Field name="name">
            {(field) => (
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-medium">Nama</span>
                <Input
                  required
                  disabled={field.form.state.isSubmitting}
                  id={`input-${field.name}`}
                  name={field.name}
                  placeholder="mis. Syarifah"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  onBlur={field.handleBlur}
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </label>
            )}
          </form.Field>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Peran</span>
            <Badge variant="secondary">User</Badge>
          </div>
          <TextError>{error}</TextError>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" asChild variant="outline">
              <DialogClose type="button">Batal</DialogClose>
            </Button>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <Button type="submit" disabled={isSubmitting}>
                  Tambahkan
                  <Spinner when={isSubmitting} />
                </Button>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
