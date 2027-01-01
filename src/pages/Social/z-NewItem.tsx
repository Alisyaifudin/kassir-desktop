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
import { Plus, Share2 } from "lucide-react";
import { TextError } from "~/components/TextError";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/Spinner";
import { useSocialForm } from "./use-social-form";
import { FieldError } from "~/components/ui/field";

export const NewItem = memo(function NewItem() {
  const [open, setOpen] = useState(false);
  const { form, error } = useSocialForm(undefined, () => setOpen(false));

  return (
    <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
      <Button asChild>
        <DialogTrigger>
          Tambah
          <Plus className="size-5" aria-hidden="true" />
        </DialogTrigger>
      </Button>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Share2 className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="text-2xl">Tambah Kontak</DialogTitle>
              <DialogDescription>
                Kontak baru untuk pelanggan atau pemasok.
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
                <span className="text-sm font-medium">Nama Kontak</span>
                <Input
                  name={field.name}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  disabled={field.form.state.isSubmitting}
                  onBlur={field.handleBlur}
                  placeholder="Nama Kontak"
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </label>
            )}
          </form.Field>
          <form.Field name="value">
            {(field) => (
              <label className="flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-medium">Isian Kontak</span>
                <Input
                  name={field.name}
                  value={field.state.value}
                  disabled={field.form.state.isSubmitting}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  onBlur={field.handleBlur}
                  placeholder="Isian Kontak"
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
              selector={(s) => ({
                isSubmitting: s.isSubmitting,
                name: s.values.name,
                value: s.values.value,
              })}
            >
              {({ isSubmitting, name, value }) => (
                <Button
                  type="submit"
                  disabled={isSubmitting || name.trim() === "" || value.trim() === ""}
                >
                  Tambah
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
