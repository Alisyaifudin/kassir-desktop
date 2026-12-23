import { useState } from "react";
import { Either } from "effect";
import { Plus, Search as SearchIcon, Trash2, Users, X } from "lucide-react";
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
import type { Customer } from "~/services/customer";
import { pageData } from "../data";
import { useCustomerForm } from "../use-customer-form";
import { PhoneField } from "../../Product/phone/ui";

export function PhoneCustomerPage() {
  const [addOpen, setAddOpen] = useState(false);
  const [search, setSearch] = useState("");

  return (
    <pageData.Provider sources={{ customers: service.customer.get.changes }}>
      <main className="flex h-full min-h-0 flex-col overflow-hidden">
        <div className="shrink-0 border-b bg-background px-4 pb-3 pt-3">
          <div className="relative flex min-w-0 items-center">
            <SearchIcon
              className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              placeholder="Cari nama atau nomor HP..."
              aria-label="Cari nama atau nomor HP"
              className="h-11 w-full min-w-0 pl-10 pr-12 text-base"
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            {search !== "" ? (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setSearch("")}
                className="absolute right-0 flex size-11 items-center justify-center rounded-full text-muted-foreground active:bg-accent"
              >
                <X className="size-5" />
              </button>
            ) : null}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <pageData.Gate
            keys={["customers"]}
            pulse={<Loading />}
            error={(error) => (
              <PhoneErrorState
                title="Pelanggan gagal dimuat"
                description="Daftar pelanggan belum bisa dibaca. Coba lagi sebentar."
                detail={error.message}
              />
            )}
          >
            {({ customers }) => (
              <CustomersList
                customers={customers}
                search={search}
                onResetSearch={() => setSearch("")}
                onAdd={() => setAddOpen(true)}
              />
            )}
          </pageData.Gate>
        </div>
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <Button className="h-11 w-full" onClick={() => setAddOpen(true)}>
            <Plus className="size-5" />
            Tambah Pelanggan
          </Button>
        </div>
        <AddCustomerSheet open={addOpen} onOpenChange={setAddOpen} />
      </main>
    </pageData.Provider>
  );
}

function CustomersList({
  customers,
  search,
  onResetSearch,
  onAdd,
}: {
  customers: Customer[];
  search: string;
  onResetSearch: () => void;
  onAdd: () => void;
}) {
  const needle = search.trim().toLowerCase();
  const filtered =
    needle === ""
      ? customers
      : customers.filter(
          (customer) =>
            customer.name.toLowerCase().includes(needle) ||
            customer.phone.toLowerCase().includes(needle),
        );

  if (customers.length === 0) {
    return (
      <PhoneEmptyState
        icon={<Users className="size-6" />}
        title="Belum ada pelanggan"
        description="Tambahkan pelanggan agar transaksi kredit dan riwayatnya tercatat."
        action={
          <Button variant="outline" className="mt-2 min-h-11" onClick={onAdd}>
            Tambah Pelanggan
          </Button>
        }
      />
    );
  }

  if (filtered.length === 0) {
    return (
      <PhoneEmptyState
        icon={<Users className="size-6" />}
        title="Pelanggan tidak ditemukan"
        description={`Tidak ada pelanggan untuk “${search.trim()}”.`}
        action={
          <Button variant="outline" className="mt-2 min-h-11" onClick={onResetSearch}>
            Reset pencarian
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          Kelola informasi pelanggan dan kontak
        </p>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary tabular-nums">
          {customers.length} pelanggan
        </span>
      </div>
      <ul className="flex flex-col gap-2.5" aria-label="Daftar pelanggan">
        {filtered.map((customer) => (
          <li key={customer.id}>
            <CustomerCard customer={customer} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function CustomerCard({ customer }: { customer: Customer }) {
  const { form, error } = useCustomerForm(customer);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { error: deleteError, pending, mutate } = useMutation(service.customer.delete.byId);

  async function confirmDelete() {
    const result = await mutate(customer.id);
    if (Either.isRight(result)) setDeleteOpen(false);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <form.Field name="name">
          {(field) => (
            <PhoneField label="Nama" htmlFor={`phone-customer-name-${customer.id}`}>
              <Input
                id={`phone-customer-name-${customer.id}`}
                name={field.name}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={field.form.state.isSubmitting}
                placeholder="Nama"
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <form.Field name="phone">
          {(field) => (
            <PhoneField label="No. Hp" htmlFor={`phone-customer-phone-${customer.id}`}>
              <Input
                id={`phone-customer-phone-${customer.id}`}
                name={field.name}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={field.form.state.isSubmitting}
                inputMode="tel"
                placeholder="No Hp"
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <button type="submit" className="hidden">
          Simpan
        </button>
      </form>
      <TextError>{error}</TextError>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
        aria-label={`Hapus ${customer.name}`}
        onClick={() => setDeleteOpen(true)}
      >
        <Trash2 className="size-4" />
        Hapus
      </Button>

      <PhoneSheet
        open={deleteOpen}
        onOpenChange={(open) => {
          if (pending) return;
          setDeleteOpen(open);
        }}
        title="Hapus pelanggan?"
        description={`${customer.name}${customer.phone.trim() === "" ? "" : ` (${customer.phone})`} akan dihapus dari daftar pelanggan.`}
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
        <div className="flex flex-col gap-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">{customer.name}</span>
            {customer.phone.trim() === "" ? "" : ` (${customer.phone})`} akan dihapus dari daftar
            pelanggan.
          </p>
          <TextError>{deleteError?.message}</TextError>
        </div>
      </PhoneSheet>
    </div>
  );
}

function AddCustomerSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { form, error } = useCustomerForm(undefined, () => onOpenChange(false));

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah Pelanggan"
      description="Pelanggan baru untuk transaksi kredit dan riwayat pembeliannya."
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
                form="phone-customer-add"
                className="min-h-11 flex-1"
                disabled={isSubmitting}
              >
                Tambahkan
                <Spinner when={isSubmitting} />
              </Button>
            </div>
          )}
        </form.Subscribe>
      }
    >
      <form
        id="phone-customer-add"
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <form.Field name="name">
          {(field) => (
            <PhoneField label="Nama" htmlFor="phone-customer-add-name">
              <Input
                id="phone-customer-add-name"
                name={field.name}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={field.form.state.isSubmitting}
                placeholder="Nama pelanggan"
                required
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <form.Field name="phone">
          {(field) => (
            <PhoneField label="No. HP" htmlFor="phone-customer-add-phone">
              <Input
                id="phone-customer-add-phone"
                name={field.name}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={field.form.state.isSubmitting}
                inputMode="tel"
                placeholder="08xx xxxx xxxx"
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
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat pelanggan">
      <Skeleton className="h-5 w-full rounded" />
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-16 rounded" />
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
