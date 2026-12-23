import { useState } from "react";
import { Either } from "effect";
import { Plus, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { useMutation } from "~/components/Loader";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useUser } from "~/hooks/use-user";
import { service } from "~/services";
import type { Cashier, Role } from "~/services/cashier";
import { pageData } from "../data";
import { useNewCashier } from "../use-new-cashier";
import { useRename } from "../use-rename";
import { PhoneField } from "../../Product/phone/ui";

const ROLE_TITLE: Record<Role, string> = { admin: "Admin", user: "User" };

export function PhoneCashierPage() {
  const [addOpen, setAddOpen] = useState(false);
  return (
    <pageData.Provider sources={{ cashiers: service.cashier.get.changes }}>
      <main className="flex h-full min-h-0 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <pageData.Gate
            keys={["cashiers"]}
            pulse={<Loading />}
            error={(error) => (
              <PhoneErrorState
                title="Daftar kasir gagal dimuat"
                description="Akun kasir belum bisa dibaca. Coba lagi sebentar."
                detail={error.message}
              />
            )}
          >
            {({ cashiers }) => <CashierList cashiers={cashiers} onAdd={() => setAddOpen(true)} />}
          </pageData.Gate>
        </div>
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <Button className="h-11 w-full" onClick={() => setAddOpen(true)}>
            <Plus className="size-5" />
            Tambah Kasir
          </Button>
        </div>
        <AddCashierSheet open={addOpen} onOpenChange={setAddOpen} />
      </main>
    </pageData.Provider>
  );
}

function CashierList({
  cashiers,
  onAdd,
}: {
  cashiers: Cashier[];
  onAdd: () => void;
}) {
  if (cashiers.length === 0) {
    return (
      <PhoneEmptyState
        icon={<UserRound className="size-6" />}
        title="Belum ada akun kasir"
        description="Tambahkan kasir agar bisa dipilih saat login."
        action={
          <Button variant="outline" className="mt-2 min-h-11" onClick={onAdd}>
            Tambah Kasir
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          Kelola akun kasir dan peran pengguna
        </p>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary tabular-nums">
          {cashiers.length} akun
        </span>
      </div>
      <ul className="flex flex-col gap-2.5" aria-label="Daftar kasir">
        {cashiers.map((cashier) => (
          <li key={cashier.id}>
            <CashierCard cashier={cashier} />
          </li>
        ))}
      </ul>
      <p className="px-1 text-[11px] text-muted-foreground">
        Peran akun menentukan akses menu dan pengaturan.
      </p>
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
      {initial}
    </span>
  );
}

function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={
        role === "admin"
          ? "inline-flex w-fit items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary"
          : "inline-flex w-fit items-center rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
      }
    >
      {ROLE_TITLE[role]}
    </span>
  );
}

function CashierCard({ cashier }: { cashier: Cashier }) {
  const user = useUser();
  const { error, handleSubmit, loading, name } = useRename(cashier.id, cashier.name);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { error: deleteError, pending, mutate } = useMutation(service.cashier.delete);

  async function confirmDelete() {
    const result = await mutate(cashier.id);
    if (Either.isRight(result)) setDeleteOpen(false);
  }

  if (user.id === cashier.id) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border bg-card p-3">
        <Avatar name={cashier.name} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="break-words text-sm font-medium">{cashier.name}</span>
          <span className="text-[11px] text-muted-foreground">Akun Anda</span>
        </div>
        <RoleBadge role={cashier.role} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <div className="flex items-start gap-3">
          <Avatar name={cashier.name} />
          <PhoneField label="Nama" className="min-w-0 flex-1">
            <Input
              type="text"
              name="name"
              value={name.value}
              disabled={loading}
              onChange={(event) => name.setName(event.currentTarget.value)}
              aria-label={`Nama ${cashier.name}`}
              className="h-11 w-full min-w-0"
            />
          </PhoneField>
        </div>
        <PhoneField label="Peran">
          <PhoneRoleSelect cashier={cashier} />
        </PhoneField>
        <button type="submit" className="hidden">
          Simpan
        </button>
        <TextError>{error}</TextError>
      </form>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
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
        title="Hapus kasir?"
        description={`Akun ${cashier.name} tidak bisa dipilih saat login lagi. Riwayat transaksinya tetap tersimpan.`}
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
            Akun <span className="font-medium text-foreground">{cashier.name}</span> akan dihapus
            dari daftar login. Riwayat transaksinya tetap tersimpan.
          </p>
          <TextError>{deleteError?.message}</TextError>
        </div>
      </PhoneSheet>
    </div>
  );
}

function PhoneRoleSelect({ cashier }: { cashier: Cashier }) {
  const { pending, mutate } = useMutation((role: Role) =>
    service.cashier.set.role(cashier.id, role),
  );

  async function handleChange(role: string) {
    if (role !== "admin" && role !== "user") return;
    const result = await mutate(role);
    if (Either.isLeft(result)) toast.error(result.left.message);
  }

  return (
    <Select value={cashier.role} onValueChange={(role) => void handleChange(role)}>
      <SelectTrigger
        className="h-11 w-full min-w-0"
        aria-label={`Peran ${cashier.name}`}
        disabled={pending}
      >
        <SelectValue placeholder="Peran" />
      </SelectTrigger>
      <SelectContent position="item-aligned">
        <SelectItem value="admin">Admin</SelectItem>
        <SelectItem value="user">User</SelectItem>
      </SelectContent>
    </Select>
  );
}

function AddCashierSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { error, form } = useNewCashier(() => onOpenChange(false));

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah Kasir"
      description="Kasir baru bisa dipilih saat login."
      footer={
        <form.Subscribe
          selector={(state) => ({
            isSubmitting: state.isSubmitting,
            empty: state.values.name.trim() === "",
          })}
        >
          {({ isSubmitting, empty }) => (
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
                form="phone-cashier-add"
                className="min-h-11 flex-1"
                disabled={isSubmitting || empty}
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
        id="phone-cashier-add"
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <form.Field name="name">
          {(field) => (
            <PhoneField label="Nama" htmlFor="phone-cashier-name">
              <Input
                id="phone-cashier-name"
                name={field.name}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={field.form.state.isSubmitting}
                placeholder="Nama kasir"
                required
                className="h-11 w-full min-w-0"
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Peran</span>
          <div
            className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 text-base text-muted-foreground shadow-sm"
            aria-label="Peran"
          >
            <span>User (Kasir)</span>
            <span aria-hidden="true">⌄</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Akun baru dibuat sebagai kasir dengan peran User.
          </p>
        </div>
        <TextError>{error}</TextError>
      </form>
    </PhoneSheet>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat kasir">
      <Skeleton className="h-5 w-full rounded" />
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-2xl border bg-card p-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2 rounded" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
