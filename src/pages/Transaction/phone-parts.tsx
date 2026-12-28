import { useEffect, useRef, useState } from "react";
import type Decimal from "decimal.js";
import { Effect, Either } from "effect";
import { Link } from "~/services/route/react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { useStream } from "~/components/Loader";
import { service } from "~/services";
import type { MethodCatalog } from "~/services/method";
import { defaultMethodId } from "~/components/MethodPicker";
import { PhoneMethodSelects } from "~/components/cart/phone/PhoneMethodFields";
import { rupiah } from "~/components/cart/util-rupiah";
import { useDialogLock } from "~/hooks/use-dialog-lock";
import { MODE_NAMES } from "~/lib/constants";
import { cn } from "~/lib/utils";
import type { RecordMode } from "~/services/record";

const MODES: { value: RecordMode; label: string }[] = [
  { value: "incoming", label: MODE_NAMES.incoming },
  { value: "outcoming", label: MODE_NAMES.outcoming },
];

/** Phone-only Masuk/Keluar segment: full width, 44px targets, no keycaps. */
export function PhoneModeSwitch({
  value,
  onChange,
}: {
  value: RecordMode;
  onChange: (mode: RecordMode) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Jenis transaksi"
      className="grid grid-cols-2 divide-x divide-border border border-border bg-background"
    >
      {MODES.map((mode) => {
        const active = mode.value === value;
        return (
          <button
            key={mode.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(mode.value)}
            className={cn(
              "min-h-10 h-10 rounded-none px-2 text-xs font-medium transition-colors",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              active
                ? "bg-foreground text-background"
                : "bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}

/** Method + account selects for the manual transaction, defaulting to cash. */
export function PhoneTransactionMethodFields({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string) => void;
}) {
  const res = useStream(service.method.get.catalogChanges);
  if (res.type === "init") {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat metode">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-20 rounded-none" />
          <Skeleton className="h-9 w-full rounded-none" />
        </div>
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-24 rounded-none" />
          <Skeleton className="h-9 w-full rounded-none" />
        </div>
      </div>
    );
  }
  if (res.type === "error") {
    return (
      <p role="alert" className="text-sm text-destructive">
        Metode gagal dimuat: {res.error.message}
      </p>
    );
  }
  return <MethodFieldsInner catalog={res.data} value={value} onChange={onChange} />;
}

function MethodFieldsInner({
  catalog,
  value,
  onChange,
}: {
  catalog: MethodCatalog;
  value: string | null;
  onChange: (id: string) => void;
}) {
  const selected = value ?? defaultMethodId(catalog, "cash");
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (value === null) onChangeRef.current(selected);
  }, [value, selected]);
  return <PhoneMethodSelects methodId={selected} catalog={catalog} onChange={onChange} />;
}

/** Phone loading skeleton for `/transaction` before its tabs are read. */
export function PhoneTransactionLoading() {
  return (
    <div className="flex h-full flex-col" aria-busy="true" aria-label="Memuat transaksi">
      <Skeleton className="h-11 w-full rounded-none" />
      <Skeleton className="h-10 w-full rounded-none border-t border-border" />
      <div className="flex flex-col gap-2 px-3 py-3">
        <Skeleton className="h-10 w-full rounded-none" />
        <Skeleton className="h-4 w-28 rounded-none" />
        <Skeleton className="h-24 w-full rounded-none border border-border" />
        <Skeleton className="h-10 w-full rounded-none border border-border" />
      </div>
    </div>
  );
}

/** Phone bottom-sheet completion state for manual transactions. */
export function PhoneTransactionComplete({
  recordId,
  total,
  onClose,
}: {
  recordId: string;
  total: Decimal;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDialogLock(true);

  async function cancel() {
    setBusy(true);
    setError(null);
    const result = await Effect.runPromise(Effect.either(service.record.delete.byId(recordId)));
    if (Either.isLeft(result)) {
      setBusy(false);
      setError(result.left.message);
      return;
    }
    toast("Transaksi dibatalkan");
    onClose();
  }

  return (
    <PhoneSheet
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Transaksi tersimpan"
      description="Transaksi manual sudah dicatat; tidak ada stok yang berubah."
      showCloseButton={!busy}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 rounded-none border border-destructive"
            disabled={busy}
            onClick={() => void cancel()}
          >
            {busy ? "Membatalkan..." : "Batalkan"}
          </Button>
          <Button asChild variant="secondary" className="min-h-11 rounded-none border border-border">
            <Link
              to={`/records/${recordId}`}
              behavior="push"
              aria-disabled={busy}
              className={busy ? "pointer-events-none opacity-50" : undefined}
              onClick={(event) => {
                if (busy) event.preventDefault();
              }}
            >
              Lihat detail
            </Link>
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 rounded-none border border-border bg-muted/30 px-3 py-4">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="text-2xl font-bold tabular-nums">{rupiah(total, 0)}</span>
        </div>
        {error === null ? null : <p className="text-sm text-destructive">{error}</p>}
      </div>
    </PhoneSheet>
  );
}
