import { useState } from "react";
import { Either } from "effect";
import { Contact, Plus, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { useMutation } from "~/components/Loader";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { service } from "~/services";
import type { Social } from "~/services/social";
import { pageData } from "../data";
import { useSocialForm } from "../use-social-form";
import { PhoneField } from "../../Product/phone/ui";

export function PhoneSocialPage() {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <pageData.Provider sources={{ socials: service.social.get.changes }}>
      <main className="flex h-full min-h-0 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <pageData.Gate
            keys={["socials"]}
            pulse={<Loading />}
            error={(error) => (
              <PhoneErrorState
                title="Kontak gagal dimuat"
                description="Daftar kontak belum bisa dibaca. Coba lagi sebentar."
                detail={error.message}
              />
            )}
          >
            {({ socials }) => (
              <SocialsList socials={socials} onAdd={() => setAddOpen(true)} />
            )}
          </pageData.Gate>
        </div>
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <Button className="h-11 w-full" onClick={() => setAddOpen(true)}>
            <Plus className="size-5" />
            Tambah Kontak
          </Button>
        </div>
        <AddSocialSheet open={addOpen} onOpenChange={setAddOpen} />
      </main>
    </pageData.Provider>
  );
}

function SocialsList({
  socials,
  onAdd,
}: {
  socials: Social[];
  onAdd: () => void;
}) {
  if (socials.length === 0) {
    return (
      <PhoneEmptyState
        icon={<Contact className="size-6" />}
        title="Belum ada kontak media sosial"
        description="Tambahkan kontak yang akan muncul di struk transaksi."
        action={
          <Button variant="outline" className="mt-2 min-h-11" onClick={onAdd}>
            Tambah Kontak
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          Kontak yang muncul di struk transaksi
        </p>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary tabular-nums">
          {socials.length} kontak
        </span>
      </div>
      <ul className="flex flex-col gap-2.5" aria-label="Daftar kontak media sosial">
        {socials.map((social) => (
          <li key={social.id}>
            <SocialCard social={social} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function SocialCard({ social }: { social: Social }) {
  const { form, error } = useSocialForm({
    id: social.id,
    name: social.name,
    value: social.value,
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { error: deleteError, pending, mutate } = useMutation(service.social.delete.byId);

  async function confirmDelete() {
    const result = await mutate(social.id);
    if (Either.isRight(result)) setDeleteOpen(false);
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <form.Field name="name">
          {(field) => (
            <PhoneField label="Kontak" htmlFor={`phone-social-name-${social.id}`}>
              <Input
                id={`phone-social-name-${social.id}`}
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                placeholder="Nama Kontak"
                aria-label="Kontak"
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <form.Field name="value">
          {(field) => (
            <PhoneField label="Isian" htmlFor={`phone-social-value-${social.id}`}>
              <div className="flex items-end gap-2">
                <Input
                  id={`phone-social-value-${social.id}`}
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  placeholder="Isian Kontak"
                  aria-label="Isian"
                  className="h-11 min-w-0 flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Hapus ${social.name}`}
                  title="Hapus"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <button type="submit" className="hidden">
          Simpan
        </button>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (isSubmitting ? <Spinner when={true} /> : null)}
        </form.Subscribe>
      </form>
      <TextError>{error}</TextError>

      <PhoneSheet
        open={deleteOpen}
        onOpenChange={(open) => {
          if (pending) return;
          setDeleteOpen(open);
        }}
        title="Hapus Kontak"
        description="Kontak ini dihapus dari daftar dan struk transaksi."
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              disabled={pending}
              onClick={() => setDeleteOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1"
              disabled={pending}
              onClick={() => void confirmDelete()}
            >
              Hapus
              <Spinner when={pending} />
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-xl border bg-background p-3 text-sm">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Nama Kontak</span>
              <span className="break-words font-medium">{social.name}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Isian Kontak</span>
              <span className="break-all font-medium">{social.value}</span>
            </div>
          </div>
          <TextError>{deleteError?.message}</TextError>
        </div>
      </PhoneSheet>
    </div>
  );
}

function AddSocialSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { form, error } = useSocialForm(undefined, () => onOpenChange(false));

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah Kontak"
      description="Kontak baru untuk pelanggan atau pemasok."
      footer={
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1"
                disabled={isSubmitting}
                onClick={() => onOpenChange(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                form="phone-social-add"
                className="min-h-11 flex-1"
                disabled={isSubmitting}
              >
                Tambah
                <Spinner when={isSubmitting} />
              </Button>
            </div>
          )}
        </form.Subscribe>
      }
    >
      <form
        id="phone-social-add"
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <form.Field name="name">
          {(field) => (
            <PhoneField label="Nama Kontak" htmlFor="phone-social-add-name">
              <Input
                id="phone-social-add-name"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                disabled={field.form.state.isSubmitting}
                placeholder="mis. WhatsApp"
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <form.Field name="value">
          {(field) => (
            <PhoneField
              label="Isian Kontak"
              htmlFor="phone-social-add-value"
              hint="Nomor telepon, username, atau tautan toko."
            >
              <Input
                id="phone-social-add-value"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                disabled={field.form.state.isSubmitting}
                placeholder="Nomor atau tautan"
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <TextError>{error}</TextError>
      </form>
    </PhoneSheet>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat kontak">
      <Skeleton className="h-5 w-full rounded" />
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-11 w-full rounded-md" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-16 rounded" />
            <Skeleton className="h-11 w-full rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
