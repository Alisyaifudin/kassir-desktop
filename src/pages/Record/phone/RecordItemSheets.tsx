import { useEffect, useState } from "react";
import { Effect, Either } from "effect";
import { CircleAlert, Trash2 } from "lucide-react";
import { useStream } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { InputCurrency } from "~/components/ui/input-currency";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { MethodPicker } from "~/components/MethodPicker";
import { useUser } from "~/hooks/use-user";
import { MODE_NAMES } from "~/lib/constants";
import { service } from "~/services";
import type { RecordFull, RecordListing } from "~/services/record";
import { useBack } from "~/services/route/react";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { useSaveEdit } from "../Item/z-Detail/z-Edit/use-edit";
import { useChangeMode } from "../Item/z-Detail/z-Edit/use-change-mode";
import { useToCredit } from "../Item/z-Detail/z-Edit/use-to-credit";
import { useDebt } from "../Item/z-Detail/z-Debt/use-debt";
import { useChangeLineCapital } from "../z-Detail/z-LineCapital/use-change-line-capital";
import { usePayments } from "../z-Detail/use-payments";
import { roundToFix } from "~/services/record/round";

export function PhoneEditSheet({
  record,
  open,
  onOpenChange,
}: {
  record: RecordFull;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const edit = useSaveEdit(record, close, open);
  const isAdmin = useUser().role === "admin";
  const { loading: changing, error: changeError, change } = useChangeMode(record.id);
  const { loading: crediting, error: creditError, makeCredit } = useToCredit(record.id, close);
  const [confirmMode, setConfirmMode] = useState(false);
  const next = record.mode === "incoming" ? "outcoming" : "incoming";
  const modeBody = next === "outcoming" ? "pembelian" : "penjualan";

  return (
    <>
      <PhoneSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Sunting catatan"
        description="Ubah catatan pada catatan riwayat ini."
        footer={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-none border border-border"
              disabled={edit.loading}
              onClick={close}
            >
              Batal
            </Button>
            <Button
              type="button"
              className="min-h-11 flex-1 rounded-none"
              disabled={edit.loading}
              onClick={() => void edit.save()}
            >
              Simpan <Spinner when={edit.loading} />
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-2 rounded-none border border-primary/20 bg-primary/5 p-3 text-sm">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="min-w-0 text-muted-foreground">
              Perubahan hanya berlaku untuk catatan riwayat ini.
            </p>
          </div>

          <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
            <span>Catatan</span>
            <Textarea
              value={edit.note}
              onChange={(event) => edit.setNote(event.currentTarget.value)}
              rows={4}
              disabled={edit.loading}
              className="min-h-24 rounded-none border border-border"
            />
          </label>
          <TextError>{edit.error}</TextError>

          {record.creditAt === null && record.mode === "outcoming" ? (
            <div className="flex flex-col gap-1 rounded-none border border-destructive/30 bg-destructive/5 p-3">
              <p className="text-sm font-medium text-destructive">Ubah jadi kredit</p>
              <p className="text-xs text-muted-foreground">
                Tandai catatan ini sebagai utang pelanggan yang belum dibayar.
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-1 min-h-11 rounded-none border border-destructive/50 text-destructive"
                disabled={crediting}
                onClick={() => void makeCredit()}
              >
                Ubah jadi kredit <Spinner when={crediting} />
              </Button>
              <TextError>{creditError}</TextError>
            </div>
          ) : null}

          {isAdmin ? (
            <div className="flex flex-col gap-2 rounded-none border border-destructive/30 bg-destructive/5 p-3">
              <p className="text-sm font-medium text-destructive">Mode transaksi</p>
              <p className="text-sm text-muted-foreground">
                Mode saat ini: {MODE_NAMES[record.mode]}. Mengubah mode membuat catatan baru dengan
                isi yang sama, lalu menghapus yang lama.
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-none border border-destructive/50 text-destructive"
                disabled={changing}
                onClick={() => setConfirmMode(true)}
              >
                Ubah jadi {MODE_NAMES[next]}
              </Button>
              <TextError>{changeError}</TextError>
            </div>
          ) : null}
        </div>
      </PhoneSheet>

      <PhoneSheet
        open={confirmMode}
        onOpenChange={setConfirmMode}
        title={`Ubah jadi ${MODE_NAMES[next]}?`}
        description={`Catatan ini dibuat ulang sebagai ${modeBody} lalu yang lama dihapus.`}
        footer={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-none border border-border"
              disabled={changing}
              onClick={() => setConfirmMode(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1 rounded-none border border-destructive"
              disabled={changing}
              onClick={() => void change(next)}
            >
              Ubah jadi {MODE_NAMES[next]} <Spinner when={changing} />
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">
          Tindakan ini tidak bisa dibatalkan. Catatan lama akan dihapus setelah catatan baru dibuat.
        </p>
      </PhoneSheet>
    </>
  );
}

export function PhoneDeleteRecordSheet({
  recordId,
  open,
  onOpenChange,
  onDeleted,
}: {
  recordId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const back = useBack("/records");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setLoading(true);
    setError(null);
    const result = await Effect.runPromise(
      service.record.delete.byId(recordId).pipe(Effect.either),
    );
    setLoading(false);
    if (Either.isLeft(result)) {
      setError(result.left.message);
      return;
    }
    onOpenChange(false);
    if (onDeleted !== undefined) onDeleted();
    else back();
  }

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Hapus catatan riwayat?"
      description="Catatan riwayat ini beserta barisnya dihapus permanen. Foto yang hanya dimiliki catatan ini ikut terhapus dari perangkat dan tidak bisa diunduh ulang."
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-none border border-border"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 flex-1 rounded-none border border-destructive"
            disabled={loading}
            onClick={() => void handleDelete()}
          >
            Hapus <Spinner when={loading} />
          </Button>
        </div>
      }
    >
      <TextError>{error}</TextError>
    </PhoneSheet>
  );
}

export function PhonePaymentSheet({
  record,
  onOpenChange,
}: {
  record: RecordFull;
  onOpenChange: (open: boolean) => void;
}) {
  const pay = usePayments(record);
  const catalog = useStream(service.method.get.catalogChanges);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    pay.start();
    // The sheet is mounted only while open, so starting the draft once is the
    // same moment the desktop pencil opens it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!attempted) return;
    if (!pay.editing && pay.error === null) {
      setAttempted(false);
      onOpenChange(false);
    }
  }, [attempted, pay.editing, pay.error, onOpenChange]);

  function close() {
    pay.cancel();
    onOpenChange(false);
  }

  return (
    <PhoneSheet
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="Sunting pembayaran"
      description="Atur metode dan jumlah yang diterima untuk catatan ini."
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-none border border-border"
            disabled={pay.pending}
            onClick={close}
          >
            Batalkan
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-1 rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90"
            disabled={pay.pending}
            onClick={() => {
              setAttempted(true);
              void pay.save();
            }}
          >
            Simpan <Spinner when={pay.pending} />
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {pay.draft.map((payment, index) => (
          <div key={payment.id} className="flex flex-col gap-2 rounded-none border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">Pembayaran {index + 1}</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Hapus pembayaran ${index + 1}`}
                className="size-10 rounded-none border border-destructive text-destructive"
                disabled={pay.pending || pay.draft.length <= 1}
                onClick={() => pay.remove(payment.id)}
              >
                <Trash2 className="size-5" />
              </Button>
            </div>
            {catalog.type === "success" ? (
              <MethodPicker
                methodId={payment.methodId}
                catalog={catalog.data}
                onChange={(methodId) => pay.patch(payment.id, { methodId })}
              />
            ) : catalog.type === "error" ? (
              <TextError>{catalog.error.message}</TextError>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Spinner when /> Memuat metode…
              </div>
            )}
            <div className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">Jumlah</span>
              <InputCurrency
                value={payment.pay}
                onValueChange={(value) => pay.patch(payment.id, { pay: value })}
                placeholder="0"
                aria-label={`Jumlah pembayaran ${index + 1}`}
                disabled={pay.pending}
                className="min-h-11 w-full rounded-none border border-border bg-transparent px-3 py-2 text-right"
              />
            </div>
          </div>
        ))}

        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full rounded-none border border-border"
          disabled={pay.pending}
          onClick={() => pay.add()}
        >
          + Tambah metode
        </Button>

        <div className="flex items-center justify-between gap-2 rounded-none border border-border bg-muted/30 p-3 text-sm">
          <span>Total pembayaran</span>
          <span className="font-semibold tabular-nums">
            Rp{pay.paid.toLocaleString("id-ID")}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className={pay.change < 0 ? "text-destructive" : "text-muted-foreground"}>
            {pay.change < 0 ? "Kurang" : "Kembalian"}
          </span>
          <span
            className={
              pay.change < 0
                ? "font-semibold tabular-nums text-destructive"
                : "font-semibold tabular-nums"
            }
          >
            Rp{Math.abs(pay.change).toLocaleString("id-ID")}
          </span>
        </div>
        <TextError>{pay.error}</TextError>
      </div>
    </PhoneSheet>
  );
}

export function PhoneDebtSheet({
  recordId,
  grandTotal,
  open,
  onOpenChange,
}: {
  recordId: string;
  grandTotal: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { form, error, loading, total, change } = useDebt({
    recordId,
    grandTotal,
    onClose: () => onOpenChange(false),
  });

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Bayar Kredit"
      description="Isi jumlah yang diterima. Catatan keluar dari daftar utang setelah lunas."
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-none border border-border"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                form="phone-pay-credit-form"
                className="min-h-11 flex-1 rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90"
                disabled={isSubmitting || loading || change < 0}
              >
                Bayar <Spinner when={isSubmitting || loading} />
              </Button>
            )}
          </form.Subscribe>
        </div>
      }
    >
      <form
        id="phone-pay-credit-form"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <form.Field name="pay">
          {(field) => (
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              <span>Bayaran</span>
              <Input
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={loading}
                type="number"
                inputMode="decimal"
                name={field.name}
                id={field.name}
                className="min-h-11 w-full rounded-none border border-border"
              />
              {field.state.meta.errors.length > 0 ? (
                <span className="text-xs text-destructive">
                  {field.state.meta.errors.map((err) => err?.message).join(", ")}
                </span>
              ) : null}
            </label>
          )}
        </form.Field>
        <form.Field name="rounding">
          {(field) => (
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              <span>Pembulatan</span>
              <Input
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                onBlur={field.handleBlur}
                disabled={loading}
                type="number"
                inputMode="decimal"
                name={field.name}
                id={field.name}
                className="min-h-11 w-full rounded-none border border-border"
              />
              {field.state.meta.errors.length > 0 ? (
                <span className="text-xs text-destructive">
                  {field.state.meta.errors.map((err) => err?.message).join(", ")}
                </span>
              ) : null}
            </label>
          )}
        </form.Field>
        <dl className="flex flex-col gap-2 rounded-none border border-border bg-muted/30 p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">Total</dt>
            <dd className="font-semibold tabular-nums">Rp{total.toLocaleString("id-ID")}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">Kembalian</dt>
            <dd
              className={
                change < 0
                  ? "font-semibold tabular-nums text-destructive"
                  : "font-semibold tabular-nums"
              }
            >
              Rp{change.toLocaleString("id-ID")}
            </dd>
          </div>
        </dl>
        <TextError>{error}</TextError>
      </form>
    </PhoneSheet>
  );
}

export function PhoneLineCapitalSheet({
  record,
  listing,
  onOpenChange,
}: {
  record: RecordFull;
  listing: RecordListing;
  onOpenChange: (open: boolean) => void;
}) {
  const user = useUser();
  const [capital, setCapital] = useState(listing.capital);
  const [reason, setReason] = useState("");
  const { loading, error, change } = useChangeLineCapital(record.id, listing.id, user.name);
  const money = (value: number) => roundToFix(value, record.fix).toLocaleString("id-ID");
  const believable = capital > 0 && capital < listing.price;
  const laba = (listing.price - capital) * listing.qty;

  async function save() {
    if (await change(capital, reason)) onOpenChange(false);
  }

  return (
    <PhoneSheet
      open
      onOpenChange={onOpenChange}
      title="Ubah modal tercatat?"
      description={`${listing.name} · ${listing.qty} × ${money(listing.price)}`}
      footer={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-none border border-border"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 flex-1 rounded-none border border-destructive"
            disabled={loading || reason.trim() === ""}
            onClick={() => void save()}
          >
            Ya, ubah modal <Spinner when={loading} />
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-none border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <p className="text-sm font-semibold">Hati-hati: ini menulis ulang angka uang.</p>
          <p>
            Modal baris ini adalah salinan harga beli saat transaksi. Menimpanya mengubah laba
            catatan ini saja; stok tidak ikut diperbaiki dan angka lama tidak bisa dikembalikan
            dari layar ini.
          </p>
        </div>
        <div className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">Modal sekarang</span>
          <span className="text-base font-semibold tabular-nums">{money(listing.capital)}</span>
        </div>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span>Modal baru</span>
          <InputCurrency
            value={capital}
            onValueChange={setCapital}
            disabled={loading}
            className="min-h-11 w-full rounded-none border border-border bg-transparent px-3 py-2"
          />
        </label>
        <p className={believable ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
          {believable
            ? `Laba baris ini menjadi ${money(laba)} (harga jual ${money(listing.price)} − modal ${money(capital)}, × ${listing.qty}).`
            : "Laporan hanya percaya modal yang di atas nol dan di bawah harga jual, jadi dengan angka ini laba baris tetap dibaca — (tidak diketahui)."}
        </p>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span>Alasan</span>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
            rows={2}
            disabled={loading}
            placeholder="mis. salah input waktu beli"
            className="rounded-none border border-border"
          />
        </label>
        <TextError>{error}</TextError>
      </div>
    </PhoneSheet>
  );
}

/** A tiny copy-button used by the detail identity card. */
export function CopyRecordIdButton({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-h-9 h-9 rounded-none px-2 text-xs text-muted-foreground"
      onClick={() => {
        void Promise.resolve(navigator.clipboard?.writeText(id)).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? "Tersalin" : "Salin"}
    </Button>
  );
}
