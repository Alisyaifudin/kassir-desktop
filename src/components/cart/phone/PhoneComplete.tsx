import { useEffect, useRef, useState } from "react";
import Decimal from "decimal.js";
import { Effect, Either } from "effect";
import { Link } from "~/services/route/react";
import { Button } from "~/components/ui/button";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { service } from "~/services";
import { programPrintReceipt } from "~/pages/Record/Item/z-Receipt/program-print-receipt";
import { rupiah } from "~/components/cart/util-rupiah";
import { useDialogLock } from "~/hooks/use-dialog-lock";
import type { PaidMethod } from "~/components/cart/paid-methods";

/** Phone bottom-sheet completion state for a committed sale or purchase. */
export function PhoneCartComplete({
  mode,
  recordId,
  total,
  change,
  fix,
  methods,
  credit = false,
  onRestoreStart,
  onRestoreEnd,
  onRestored,
  onClose,
}: {
  mode: "sale" | "purchase";
  recordId: string;
  total: Decimal;
  change: Decimal;
  fix: number;
  methods: PaidMethod[];
  credit?: boolean;
  onRestoreStart: () => void;
  onRestoreEnd: () => void;
  onRestored: (draftId: string) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<"cancel" | "print" | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const printRef = useRef<HTMLButtonElement>(null);
  const detailRef = useRef<HTMLAnchorElement>(null);
  const printable = mode === "sale";
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useDialogLock(true);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      closeRef.current();
      return;
    }
    const timer = setTimeout(
      () => setCountdown((value) => (value === null ? null : value - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [countdown]);

  const locked = busy !== null || countdown !== null;

  useEffect(() => {
    if (!printable || locked) return;
    printRef.current?.focus();
  }, [locked, printable]);

  async function cancel() {
    setBusy("cancel");
    setError(null);
    onRestoreStart();
    const result = await Effect.runPromise(Effect.either(service.transaction.unsubmit(recordId)));
    if (Either.isLeft(result)) {
      onRestoreEnd();
      setBusy(null);
      setError(result.left.message);
      return;
    }
    onClose();
    onRestored(result.right);
  }

  async function print() {
    setBusy("print");
    setError(null);
    const result = await Effect.runPromise(Effect.either(service.record.get.byId(recordId)));
    if (Either.isLeft(result)) {
      setBusy(null);
      setError(result.left.message);
      return;
    }
    const outcome = await Effect.runPromise(programPrintReceipt(result.right));
    if (!outcome.ok) {
      setBusy(null);
      setError(outcome.message);
      return;
    }
    setBusy(null);
    setCountdown(3);
  }

  const paid = methods.reduce((sum, method) => sum.plus(method.value), new Decimal(0));
  const title =
    mode === "sale" ? "Pembayaran berhasil" : credit ? "Kredit berhasil" : "Pembelian berhasil";
  const description =
    mode === "sale"
      ? "Transaksi sudah tersimpan."
      : credit
        ? "Pembelian sudah dicatat sebagai kredit."
        : "Transaksi pembelian sudah tersimpan.";

  return (
    <PhoneSheet
      open
      onOpenChange={(next) => {
        if (!next && !locked) onClose();
      }}
      title={title}
      description={description}
      showCloseButton={!locked}
      initialFocusRef={printable ? printRef : detailRef}
      footer={
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 rounded-none border border-destructive"
              disabled={locked}
              onClick={() => void cancel()}
            >
              {busy === "cancel" ? "Membatalkan..." : "Batalkan"}
            </Button>
            <Button asChild variant="secondary" className="min-h-11 rounded-none border border-border">
              <Link
                ref={detailRef}
                to={`/records/${recordId}`}
                behavior="push"
                aria-disabled={locked}
                className={locked ? "pointer-events-none opacity-50" : undefined}
                onClick={(event) => {
                  if (locked) event.preventDefault();
                }}
              >
                Lihat detail
              </Link>
            </Button>
          </div>
          {printable ? (
            <Button
              ref={printRef}
              type="button"
              className="min-h-11 w-full rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90"
              disabled={locked}
              onClick={() => void print()}
            >
              {busy === "print" ? "Mencetak..." : countdown === null ? "Cetak" : "Tercetak"}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {credit ? (
          <p className="rounded-none border border-border bg-muted/30 px-3 py-5 text-sm text-muted-foreground">
            Tidak ada pembayaran pada transaksi ini. Kredit dibayar lewat halaman Utang.
          </p>
        ) : (
          <div className="flex flex-col gap-1 rounded-none border border-border bg-muted/30 px-3 py-4">
            {methods.length > 1 ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">Pembayaran</span>
                  <span className="text-base font-bold tabular-nums">{rupiah(paid, fix)}</span>
                </div>
                {methods.map((method) => (
                  <div key={method.id} className="flex items-center justify-between gap-3 pl-3">
                    <span className="text-sm text-muted-foreground">{method.name}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {rupiah(method.value, fix)}
                    </span>
                  </div>
                ))}
              </>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">
                  {methods[0] === undefined ? "Pembayaran" : `Pembayaran ${methods[0].name}`}
                </span>
                <span className="text-base font-bold tabular-nums">
                  {rupiah(methods[0]?.value ?? total, fix)}
                </span>
              </div>
            )}
            <div className="mt-1 flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">Kembalian</span>
              <span className="text-2xl font-bold tabular-nums">{rupiah(change, fix)}</span>
            </div>
          </div>
        )}

        {error === null ? null : <p className="text-sm text-destructive">{error}</p>}
        {countdown === null ? null : (
          <p className="text-sm text-muted-foreground">Menutup dalam {countdown} detik...</p>
        )}
      </div>
    </PhoneSheet>
  );
}
