import { useState } from "react";
import { Either } from "effect";
import { CreditCard, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { useMutation } from "~/components/Loader";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneFabButton } from "~/phone/ui/PhoneFab";
import { PhoneScrollBox } from "~/phone/ui/PhoneScrollBox";
import { DEFAULTABLE_KINDS, METHOD_NAMES, type DefaultableKind } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import type { NamedMethod } from "../util-method";
import { namedMethodsOf } from "../util-method";
import { pageData } from "../data";
import { useMethod } from "../use-method";
import { useNew } from "../use-new";
import { useRename } from "../use-rename";
import { useSelectDefault } from "../use-select-default";
import { PhoneField, PhoneSwitch } from "../../Product/phone/ui";

export function PhoneMethodPage() {
  const [kind] = useMethod();
  const [addOpen, setAddOpen] = useState(false);

  return (
    <pageData.Provider sources={{ catalog: service.method.get.catalogChanges }}>
      <main className="relative flex h-full min-h-0 flex-col overflow-hidden">
        <PhoneScrollBox suffix="methods-list" className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-20">
          <pageData.Gate
            keys={["catalog"]}
            delay={0}
            pulse={<Loading />}
            error={(error) => (
              <PhoneErrorState
                title="Metode pembayaran gagal dimuat"
                description="Daftar metode belum bisa dibaca. Coba lagi sebentar."
                detail={error.message}
              />
            )}
          >
            {({ catalog }) => (
              <MethodContent kind={kind} methods={catalog.methods} defVal={catalog.defaults[kind]} />
            )}
          </pageData.Gate>
        </PhoneScrollBox>
        <PhoneFabButton label="Tambah Metode" onClick={() => setAddOpen(true)} />
        <AddMethodSheet open={addOpen} onOpenChange={setAddOpen} kind={kind} />
      </main>
    </pageData.Provider>
  );
}

function MethodContent({
  kind,
  methods,
  defVal,
}: {
  kind: DefaultableKind;
  methods: import("~/services/method").Method[];
  defVal?: string;
}) {
  const [, setMethod] = useMethod();
  const tree = namedMethodsOf(methods, kind);

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          Kelola metode pembayaran yang tersedia
        </p>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary tabular-nums">
          {DEFAULTABLE_KINDS.length} jenis
        </span>
      </div>

      <div className="phone-scroll-x phone-fade-x flex items-center gap-2">
        {DEFAULTABLE_KINDS.map((item) => {
          const active = item === kind;
          const count = namedMethodsOf(methods, item).length;
          return (
            <button
              key={item}
              type="button"
              aria-pressed={active}
              onClick={() => setMethod(item)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                active
                  ? "border-transparent bg-foreground text-background"
                  : "border-border bg-background text-foreground",
              )}
            >
              {METHOD_NAMES[item]}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs tabular-nums",
                  active ? "bg-background/20 text-background" : "bg-muted text-muted-foreground",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-xs font-medium text-muted-foreground">
        Metode bertipe {METHOD_NAMES[kind]}
      </p>

      {tree.length === 0 ? (
        <PhoneEmptyState
          icon={<CreditCard className="size-6" />}
          title={`Belum ada metode ${METHOD_NAMES[kind]}`}
          description="Tambahkan metode agar bisa dipilih saat pembayaran."
        />
      ) : (
        <ul className="flex flex-col gap-2.5" aria-label={`Metode ${METHOD_NAMES[kind]}`}>
          {tree.map((method) => (
            <li key={method.id}>
              <MethodCard method={method} defVal={defVal} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MethodCard({ method, defVal }: { method: NamedMethod; defVal?: string }) {
  const { handleSubmit, error, loading, dirty, internal, publicName } = useRename(
    method.id,
    method.internalName,
    method.publicName,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { error: deleteError, pending, mutate } = useMutation(service.method.delete.byId);
  const isDefault = method.id === defVal;
  const handleDefault = useSelectDefault({ kind: method.kind, id: method.id, defVal });

  async function confirmDelete() {
    const result = await mutate(method.id);
    if (Either.isRight(result)) setDeleteOpen(false);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {isDefault ? (
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                Bawaan
              </span>
            ) : null}
            <span className="text-xs text-muted-foreground">{METHOD_NAMES[method.kind]}</span>
          </div>
          {dirty ? (
            <Button type="submit" size="sm" className="h-11" disabled={loading}>
              Simpan
              <Spinner when={loading} className="size-4" />
            </Button>
          ) : (
            <Spinner when={loading} />
          )}
        </div>
        <PhoneField label="Nama internal" className="min-w-0">
          <Input
            name="internalName"
            value={internal.value}
            onChange={(event) => internal.set(event.currentTarget.value)}
            aria-label={`Nama internal ${method.internalName}`}
            placeholder="mis. BNI"
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
        <PhoneField label="Nama publik" className="min-w-0">
          <Input
            name="publicName"
            value={publicName.value}
            onChange={(event) => publicName.set(event.currentTarget.value)}
            aria-label={`Nama publik ${method.internalName}`}
            placeholder="mis. BNI"
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
        <TextError>{error}</TextError>
      </form>

      <div className="flex items-center justify-between gap-3 border-t pt-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">Jadikan metode bawaan</span>
          <span className="text-xs text-muted-foreground">
            Tampil pertama saat pembayaran
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <PhoneSwitch
            checked={isDefault}
            onCheckedChange={() => handleDefault()}
            label={`Jadikan ${method.internalName} metode bawaan`}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Hapus ${method.internalName}`}
            title="Hapus"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <PhoneSheet
        open={deleteOpen}
        onOpenChange={(open) => {
          if (pending) return;
          setDeleteOpen(open);
        }}
        title="Hapus metode?"
        description={`Metode ${method.internalName} akan dihapus dari daftar pembayaran.`}
      >
        <div className="flex flex-col gap-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Metode <span className="font-medium text-foreground">{method.internalName}</span> akan
            dihapus dari daftar pembayaran.
          </p>
          <TextError>{deleteError?.message}</TextError>
          <div className="flex gap-2 pt-2">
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
        </div>
      </PhoneSheet>
    </div>
  );
}

function AddMethodSheet({
  open,
  onOpenChange,
  kind,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: DefaultableKind;
}) {
  const { handleSubmit, error, loading, internal, publicName } = useNew(
    () => onOpenChange(false),
  );
  const empty = internal.value.trim() === "";

  return (
    <PhoneSheet
      open={open}
      onOpenChange={(next) => {
        if (loading) return;
        onOpenChange(next);
      }}
      title="Tambah Jenis Pembayaran"
      description="Metode pembayaran baru, misalnya Tunai, QRIS, atau Transfer."
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="phone-method-add"
            className="min-h-11 flex-1"
            disabled={loading || empty}
          >
            Tambah
            <Spinner when={loading} />
          </Button>
        </div>
      }
    >
      <form id="phone-method-add" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <PhoneField label="Nama internal" htmlFor="phone-method-internal" error={error ?? undefined}>
          <Input
            id="phone-method-internal"
            name="internalName"
            placeholder="mis. BNI"
            value={internal.value}
            onChange={(event) => internal.set(event.currentTarget.value)}
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
        <PhoneField label="Nama publik" htmlFor="phone-method-public">
          <Input
            id="phone-method-public"
            name="publicName"
            placeholder="Kosongkan bila sama dengan nama internal"
            value={publicName.value}
            onChange={(event) => publicName.set(event.currentTarget.value)}
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Jenis</span>
          <div
            className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 text-base text-muted-foreground shadow-sm"
            aria-label="Jenis"
          >
            <span>{METHOD_NAMES[kind]}</span>
            <span aria-hidden="true">⌄</span>
          </div>
        </div>
      </form>
    </PhoneSheet>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat metode">
      <Skeleton className="h-5 w-full rounded" />
      <div className="flex gap-2">
        <Skeleton className="h-11 w-28 rounded-full" />
        <Skeleton className="h-11 w-24 rounded-full" />
        <Skeleton className="h-11 w-24 rounded-full" />
      </div>
      {Array.from({ length: 2 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-11 w-full rounded-md" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-11 w-full rounded-md" />
          </div>
          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-6 w-11 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
