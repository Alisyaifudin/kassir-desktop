import { PhoneScrollBox } from "~/phone/ui/PhoneScrollBox";
import { useState } from "react";
import { Either } from "effect";
import { Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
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
import { useMutation, useStream } from "~/components/Loader";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneFabButton } from "~/phone/ui/PhoneFab";
import { useUser } from "~/hooks/use-user";
import { service } from "~/services";
import type { Cashier } from "~/services/cashier";
import { CUSTOM_POLICY_ID, USER_POLICY_ID, isSuperAdminOnly } from "~/lib/permissions";
import { PolicyPermissionPicker } from "~/components/PolicyPermissionPicker";
import { PolicySummary } from "~/components/PolicySummary";
import { pageData } from "../data";
import { useNewCashier } from "../use-new-cashier";
import { useRename } from "../use-rename";
import { PhoneField } from "../../Product/phone/ui";

export function PhoneCashierPage() {
  const [addOpen, setAddOpen] = useState(false);
  return (
    <pageData.Provider sources={{ cashiers: service.cashier.get.changes }}>
      <main className="relative flex h-full min-h-0 flex-col overflow-hidden">
        <PhoneScrollBox suffix="cashiers-list" className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-20">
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
            {({ cashiers }) => <CashierList cashiers={cashiers} />}
          </pageData.Gate>
        </PhoneScrollBox>
        <PhoneFabButton label="Tambah Kasir" onClick={() => setAddOpen(true)} />
        <AddCashierSheet open={addOpen} onOpenChange={setAddOpen} />
      </main>
    </pageData.Provider>
  );
}

function CashierList({ cashiers }: { cashiers: Cashier[] }) {
  if (cashiers.length === 0) {
    return (
      <PhoneEmptyState
        icon={<UserRound className="size-6" />}
        title="Belum ada akun kasir"
        description="Tambahkan kasir agar bisa dipilih saat login."

      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          Kelola akun kasir dan kebijakan akses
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
        Kebijakan akun menentukan menu dan pengaturan yang boleh dibuka.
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

function PolicyBadge({ name }: { name: string }) {
  return (
    <span className="inline-flex w-fit items-center rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      {name}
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
        <PolicyBadge name={cashier.policyName} />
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
        <PhoneField label="Kebijakan & izin">
          <PhonePolicySelect cashier={cashier} />
          <PhonePermissionsButton cashier={cashier} />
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

function PhonePolicySelect({ cashier }: { cashier: Cashier }) {
  const policiesRes = useStream(service.policy.get.changes);
  const policies = policiesRes.type === "success" ? policiesRes.data : [];
  const { pending, mutate } = useMutation((policyId: string) =>
    service.cashier.set.policy(cashier.id, policyId),
  );

  async function handleChange(policyId: string) {
    const result = await mutate(policyId);
    if (Either.isLeft(result)) toast.error(result.left.message);
  }

  return (
    <Select
      value={cashier.policyId}
      onValueChange={(policyId) => void handleChange(policyId)}
      disabled={policiesRes.type === "init"}
    >
      <SelectTrigger
        className="h-11 w-full min-w-0"
        aria-label={`Kebijakan ${cashier.name}`}
        disabled={pending}
      >
        <SelectValue placeholder="Kebijakan" />
      </SelectTrigger>
      <SelectContent position="item-aligned">
        {policies.map((policy) => (
          <SelectItem key={policy.id} value={policy.id}>
            {policy.name}
          </SelectItem>
        ))}
        <SelectItem value={CUSTOM_POLICY_ID} disabled>
          Custom
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

function PhonePermissionsButton({ cashier }: { cashier: Cashier }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full gap-1.5"
        onClick={() => setOpen(true)}
      >
        Atur izin ({cashier.permissions.length})
      </Button>
      <PhonePermissionsSheet cashier={cashier} open={open} onOpenChange={setOpen} />
    </>
  );
}

function editablePermissions(codes: readonly string[]): string[] {
  return codes.filter((code) => !isSuperAdminOnly(code));
}

function samePermissionSet(a: ReadonlySet<string>, b: readonly string[]): boolean {
  return a.size === b.length && b.every((code) => a.has(code));
}

function PhonePermissionsSheet({
  cashier,
  open,
  onOpenChange,
}: {
  cashier: Cashier;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(editablePermissions(cashier.permissions)),
  );
  const { error, pending, mutate } = useMutation((permissions: string[]) =>
    service.cashier.set.permissions(cashier.id, permissions),
  );

  async function save() {
    if (samePermissionSet(selected, editablePermissions(cashier.permissions))) {
      onOpenChange(false);
      return;
    }
    const result = await mutate([...selected]);
    if (Either.isRight(result)) onOpenChange(false);
  }

  return (
    <PhoneSheet
      open={open}
      onOpenChange={(next) => {
        if (next) setSelected(new Set(editablePermissions(cashier.permissions)));
        if (pending) return;
        onOpenChange(next);
      }}
      title={`Atur izin ${cashier.name}`}
      description="Izin disimpan pada akun ini. Jika tidak cocok dengan kebijakan mana pun, kebijakan akun menjadi Custom."
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-1"
            disabled={pending}
            onClick={() => void save()}
          >
            Simpan izin
            <Spinner when={pending} />
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">
          Izin khusus Admin hanya berlaku lewat preset Admin dan tidak bisa dipilih manual.
        </p>
        <PolicyPermissionPicker selected={selected} onChange={setSelected} />
        <TextError>{error?.message ?? null}</TextError>
      </div>
    </PhoneSheet>
  );
}

function AddCashierSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [policyId, setPolicyId] = useState<string>(USER_POLICY_ID);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const { create, error, pending } = useNewCashier(() => onOpenChange(false));
  const policiesRes = useStream(service.policy.get.changes);
  const policies = policiesRes.type === "success" ? policiesRes.data : [];
  const custom = policyId === CUSTOM_POLICY_ID;
  const selectedPolicy = policies.find((policy) => policy.id === policyId) ?? null;
  const ready =
    name.trim() !== "" &&
    (custom ? selected.size > 0 : policyId !== "" && selectedPolicy !== null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || pending) return;
    const ok = await create({
      name: name.trim(),
      policyId: custom ? CUSTOM_POLICY_ID : policyId,
      ...(custom ? { permissions: [...selected] } : {}),
    });
    if (ok) {
      setName("");
      setPolicyId(USER_POLICY_ID);
      setSelected(new Set());
    }
  }

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah Kasir"
      description="Kasir baru bisa dipilih saat login."
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="phone-cashier-add"
            className="min-h-11 flex-1"
            disabled={pending || !ready}
          >
            Tambahkan
            <Spinner when={pending} />
          </Button>
        </div>
      }
    >
      <form
        id="phone-cashier-add"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(event);
        }}
        className="flex flex-col gap-3"
      >
        <PhoneField label="Nama" htmlFor="phone-cashier-name">
          <Input
            id="phone-cashier-name"
            name="name"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            disabled={pending}
            placeholder="Nama kasir"
            required
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Kebijakan</span>
          <Select value={policyId} onValueChange={setPolicyId} disabled={pending}>
            <SelectTrigger className="h-11 w-full min-w-0">
              <SelectValue placeholder="Pilih kebijakan" />
            </SelectTrigger>
            <SelectContent position="item-aligned">
              {policies.map((policy) => (
                <SelectItem key={policy.id} value={policy.id}>
                  {policy.name}
                </SelectItem>
              ))}
              <SelectItem value={CUSTOM_POLICY_ID}>Custom — pilih izin sendiri</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Preset izin; memilih Custom berarti izin diatur manual pada akun ini.
          </p>
        </div>
        {custom ? (
          <div className="max-h-72 overflow-y-auto rounded-xl border p-3">
            <PolicyPermissionPicker selected={selected} onChange={setSelected} />
          </div>
        ) : selectedPolicy === null ? (
          <p className="text-xs text-muted-foreground">Memuat kebijakan…</p>
        ) : (
          <PolicySummary policy={selectedPolicy} />
        )}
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
