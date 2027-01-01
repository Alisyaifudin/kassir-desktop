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
import { useCustomerForm } from "./use-customer-form";
import { FieldError } from "~/components/ui/field";
import { FIELD_LABELS } from "./util-customer";

export const NewCustomer = memo(function NewCustomer() {
  const [open, setOpen] = useState(false);
  const { form, error } = useCustomerForm(undefined, () => setOpen(false));

  return (
    <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
      <Button asChild>
        <DialogTrigger>
          Tambah Pelanggan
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
              <DialogTitle className="text-2xl">Tambah Pelanggan</DialogTitle>
              <DialogDescription>
                Pelanggan baru untuk transaksi kredit dan riwayat pembeliannya.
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
                <span className="text-sm font-medium">{FIELD_LABELS.name}</span>
                <Input
                  required
                  id={`input-${field.name}`}
                  placeholder="Nama"
                  name={field.name}
                  disabled={field.form.state.isSubmitting}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  onBlur={field.handleBlur}
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </label>
            )}
          </form.Field>
          <form.Field name="phone">
            {(field) => (
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-medium">{FIELD_LABELS.phone}</span>
                <Input
                  id={`input-${field.name}`}
                  name={field.name}
                  inputMode="tel"
                  placeholder="No. Hp"
                  disabled={field.form.state.isSubmitting}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  onBlur={field.handleBlur}
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </label>
            )}
          </form.Field>
          <TextError>{error}</TextError>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" asChild variant="outline">
              <DialogClose type="button">Batal</DialogClose>
            </Button>
            <form.Subscribe
              selector={(state) => ({
                isSubmitting: state.isSubmitting,
                name: state.values.name,
              })}
            >
              {({ isSubmitting, name }) => (
                <Button type="submit" disabled={isSubmitting || name.trim() === ""}>
                  Tambahkan <Spinner when={isSubmitting} />
                </Button>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
