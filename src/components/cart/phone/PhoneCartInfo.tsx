import { useRef, useState, type ReactNode } from "react";
import { Effect } from "effect";
import { Temporal } from "temporal-polyfill";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  NotepadText,
  Trash2,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Combobox } from "~/components/ui/combobox";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { TextError } from "~/components/TextError";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { useImageUrl } from "~/hooks/use-image";
import { epochFromPlain, plainFromEpoch } from "~/lib/date";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import type { Supplier } from "~/services/supplier";
import type { Customer } from "~/services/customer";
import type { Draft as DraftModel, DraftImage } from "~/services/transaction";
import type { DraftMode } from "~/services/transaction";
import { run } from "~/components/cart/run";
import { useFlipMode } from "~/components/cart/use-flip-mode";

/** Collapsible Info pembelian card on the payment stage. */
export function PhoneInfoAccordion({
  summary,
  children,
  defaultOpen = false,
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-none border border-border bg-card text-card-foreground">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-10 w-full items-center justify-between gap-2 rounded-none px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs font-semibold">Info pembelian</span>
          <span className="truncate text-[10px] text-muted-foreground">{summary}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <div className="flex flex-col gap-2 border-t border-border px-2 py-2">{children}</div>
      ) : null}
    </section>
  );
}

/** A card row that opens the phone note sheet. */
export function PhoneNoteRow({
  value,
  onSave,
  description = "Catatan untuk transaksi ini; ikut tersimpan di transaksi.",
  compact = false,
}: {
  value: string;
  onSave: (value: string) => void;
  description?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const written = value.trim() !== "";

  function openSheet() {
    setDraft(value);
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        aria-label={written ? "Catatan (terisi)" : "Catatan"}
        title={written ? "Catatan (terisi)" : "Catatan"}
        onClick={openSheet}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-none border border-border bg-background text-left transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          compact ? "min-h-10 px-2 py-1.5" : "min-h-11 px-3 py-2",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <NotepadText
            aria-hidden="true"
            className={cn("shrink-0 text-muted-foreground", compact ? "size-4" : "size-5")}
          />
          <span className={cn("shrink-0 font-medium", compact ? "text-xs" : "text-sm")}>
            Catatan
          </span>
        </span>
        <span
          className={cn(
            "flex min-w-0 items-center gap-1 text-muted-foreground",
            compact ? "text-[10px]" : "text-xs",
          )}
        >
          <span className="max-w-[160px] truncate">
            {written ? value.trim() : "Tambah catatan"}
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </span>
      </button>

      <PhoneSheet
        open={open}
        onOpenChange={setOpen}
        title={compact ? <span className="text-sm">Catatan</span> : "Catatan"}
        description={description}
        bodyClassName={compact ? "gap-2 p-2.5" : undefined}
        footer={
          <div className={cn("grid grid-cols-2 gap-2", compact && "-mx-2")}>
            <Button
              type="button"
              variant="outline"
              className={cn(
                "rounded-none border border-border",
                compact ? "h-10 min-h-10 text-xs" : "min-h-11",
              )}
              onClick={() => setOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              className={cn(
                "rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90",
                compact ? "h-10 min-h-10 text-xs" : "min-h-11",
              )}
              onClick={() => {
                onSave(draft);
                setOpen(false);
              }}
            >
              Simpan catatan
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-0.5">
            <span
              className={cn(
                "text-muted-foreground select-none",
                compact ? "text-[10px] leading-none" : "text-xs",
              )}
            >
              Catatan
            </span>
            <Textarea
              rows={5}
              value={draft}
              placeholder="Catatan transaksi..."
              className={cn(
                "rounded-none border border-border",
                compact ? "min-h-20 text-sm" : "min-h-24",
              )}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
          </label>
          <p className={cn("text-muted-foreground", compact ? "text-[10px]" : "text-xs")}>
            Tersimpan bersama transaksi ini.
          </p>
        </div>
      </PhoneSheet>
    </>
  );
}

/** Presisi (decimal places) for the record. */
export function PhonePrecisionField({ draft }: { draft: DraftModel }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <label
        className="text-[10px] leading-none text-muted-foreground select-none"
        htmlFor="phone-precision"
      >
        Presisi
      </label>
      <Select
        value={draft.fix.toString()}
        onValueChange={(value) => run(service.transaction.set.fix(draft.id, Number(value)))}
      >
        <SelectTrigger
          id="phone-precision"
          aria-label="Presisi"
          className="h-9 w-full min-w-0 rounded-none border border-border bg-background px-2 text-sm"
        >
          <SelectValue>{draft.fix}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {Array.from({ length: 6 }).map((_, i) => (
              <SelectItem key={i} value={i.toString()}>
                {i}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <span className="text-[10px] text-muted-foreground">angka di belakang koma</span>
    </div>
  );
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function localDateTimeValue(epoch: number): string {
  const plain = plainFromEpoch(epoch);
  return `${plain.year}-${pad2(plain.month)}-${pad2(plain.day)}T${pad2(plain.hour)}:${pad2(plain.minute)}:${pad2(plain.second)}`;
}

function epochFromLocalInput(value: string): number | null {
  const normalized = value.length === 16 ? `${value}:00` : value;
  try {
    return epochFromPlain(Temporal.PlainDateTime.from(normalized));
  } catch {
    return null;
  }
}

/** Saat ini / backdated payment time, phone form. */
export function PhonePaymentTimeField({ draft }: { draft: DraftModel }) {
  const openedAt = useRef(Date.now());
  const id = `phone-paid-now-${draft.id}`;
  const future = draft.paidAt !== null && draft.paidAt > openedAt.current;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[10px] leading-none text-muted-foreground select-none">
        Waktu pembayaran
      </span>
      <div className="flex min-h-10 items-center gap-2">
        <Checkbox
          id={id}
          checked={draft.paidAt === null}
          onCheckedChange={(checked) =>
            run(
              service.transaction.set.paidAt(
                draft.id,
                checked === true ? null : openedAt.current,
              ),
            )
          }
        />
        <label htmlFor={id} className="min-h-10 flex-1 py-1.5 text-xs select-none">
          Saat ini
        </label>
      </div>
      {draft.paidAt === null ? null : (
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] leading-none text-muted-foreground select-none">
            Tanggal &amp; waktu
          </span>
          <Input
            type="datetime-local"
            step={1}
            value={localDateTimeValue(draft.paidAt)}
            className="h-9 min-w-0 rounded-none border border-border bg-background px-2 text-sm"
            onChange={(event) => {
              const next = epochFromLocalInput(event.currentTarget.value);
              if (next !== null) run(service.transaction.set.paidAt(draft.id, next));
            }}
          />
          {future ? (
            <span className="text-[10px] text-destructive">
              Waktu di masa depan akan dibatasi saat disimpan.
            </span>
          ) : null}
        </label>
      )}
    </div>
  );
}

/** Pelanggan picker, with the new-customer phone field. */
export function PhoneCustomerField({
  draft,
  customers,
  errorMessage,
}: {
  draft: DraftModel;
  customers: Customer[];
  errorMessage?: string | null;
}) {
  const value = draft.customerId ?? draft.customerName;
  const options = customers.map((customer) => ({
    value: customer.id,
    label: customer.name,
  }));
  const isNew = draft.customerId === null && draft.customerName.trim() !== "";
  const selected =
    draft.customerId === null
      ? undefined
      : customers.find((customer) => customer.id === draft.customerId);

  function handleChange(next: string) {
    if (next.trim() === "") {
      run(service.transaction.set.customer(draft.id, null));
      run(service.transaction.set.customerName(draft.id, ""));
      run(service.transaction.set.customerPhone(draft.id, ""));
      return;
    }
    const known = customers.find((customer) => customer.id === next);
    if (known !== undefined) {
      run(service.transaction.set.customer(draft.id, known.id));
      run(service.transaction.set.customerName(draft.id, ""));
      run(service.transaction.set.customerPhone(draft.id, ""));
      return;
    }
    run(service.transaction.set.customer(draft.id, null));
    run(service.transaction.set.customerName(draft.id, next));
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[10px] leading-none text-muted-foreground select-none">
          Pelanggan
        </span>
        <Combobox
          value={value}
          onValueChange={handleChange}
          options={options}
          placeholder="Cari atau pelanggan baru"
          emptyText="Pelanggan baru"
          className="h-9 rounded-none border border-border px-2 text-sm"
        />
      </label>
      {isNew ? (
        <>
          <label className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[10px] leading-none text-muted-foreground select-none">
              Telepon
            </span>
            <Input
              type="tel"
              inputMode="tel"
              value={draft.customerPhone}
              placeholder="Nomor telepon (opsional)"
              className="h-9 min-w-0 rounded-none border border-border bg-background px-2 text-sm"
              onChange={(event) =>
                run(service.transaction.set.customerPhone(draft.id, event.currentTarget.value))
              }
            />
          </label>
          <span className="text-[10px] text-muted-foreground">
            Pelanggan baru &ldquo;{draft.customerName}&rdquo; akan dibuat saat Bayar.
          </span>
        </>
      ) : selected === undefined ? null : (
        <span className="text-[10px] text-muted-foreground select-none">
          Telepon: {selected.phone.trim() === "" ? "—" : selected.phone}
        </span>
      )}
      {errorMessage === undefined || errorMessage === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

/** Pemasok picker, with the new-supplier text held on the draft. */
export function PhoneSupplierField({
  draft,
  suppliers,
  errorMessage,
}: {
  draft: DraftModel;
  suppliers: Supplier[];
  errorMessage?: string | null;
}) {
  const value = draft.supplierId ?? draft.supplierName;
  const options = suppliers.map((supplier) => ({
    value: supplier.id,
    label: supplier.name,
  }));

  function handleChange(next: string) {
    const known = suppliers.find((supplier) => supplier.id === next);
    if (known !== undefined) {
      run(service.transaction.set.supplier(draft.id, known.id));
      run(service.transaction.set.supplierName(draft.id, ""));
      return;
    }
    run(service.transaction.set.supplier(draft.id, null));
    run(service.transaction.set.supplierName(draft.id, next));
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[10px] leading-none text-muted-foreground select-none">Pemasok</span>
        <Combobox
          value={value}
          onValueChange={handleChange}
          options={options}
          placeholder="Cari atau pemasok baru"
          emptyText="Pemasok baru"
          className="h-9 rounded-none border border-border px-2 text-sm"
        />
      </label>
      {draft.supplierId === null && draft.supplierName.trim() !== "" ? (
        <p className="text-[10px] text-muted-foreground">
          Pemasok baru &ldquo;{draft.supplierName}&rdquo; akan dibuat saat Bayar.
        </p>
      ) : null}
      {errorMessage === undefined || errorMessage === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

const FLIP_NEXT: Record<DraftMode, DraftMode> = {
  incoming: "outcoming",
  outcoming: "incoming",
};

const FLIP_LABELS: Record<DraftMode, string> = {
  outcoming: "Jadikan transaksi stok",
  incoming: "Jadikan transaksi toko",
};

const FLIP_HINTS: Record<DraftMode, string> = {
  outcoming:
    "Keranjang ini berisi barang yang dibeli dari pemasok, bukan dijual ke pembeli.",
  incoming:
    "Keranjang ini berisi barang yang dijual ke pembeli, bukan dibeli dari pemasok.",
};

/** The quiet way out of a cart opened on the wrong screen. */
export function PhoneFlipModeButton({ draft }: { draft: DraftModel }) {
  const next = FLIP_NEXT[draft.mode];
  const { loading, error, flip } = useFlipMode(draft.id);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        className="h-9 min-h-9 w-full justify-start rounded-none border border-border px-2 text-xs text-muted-foreground"
        title={FLIP_HINTS[next]}
        disabled={loading}
        onClick={() => void flip(next)}
      >
        <ArrowLeftRight className="size-4" />
        {FLIP_LABELS[next]}
      </Button>
      <TextError>{error}</TextError>
    </div>
  );
}

/** Purchase note photos: add, preview in a sheet, remove. */
export function PhoneImagesField({ draft }: { draft: DraftModel }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DraftImage | null>(null);

  async function handleFiles(files: File[]) {
    setBusy(true);
    setError(null);
    for (const file of files) {
      const result = await Effect.runPromise(
        service.transaction.images.add(draft.id, file).pipe(Effect.either),
      );
      if (result._tag === "Left") {
        setError(result.left.message);
        break;
      }
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-[10px] leading-none text-muted-foreground select-none">
        Gambar nota
      </span>
      {draft.images.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">Belum ada gambar nota.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {draft.images.map((image) => (
            <ImageRow
              key={image.id}
              image={image}
              onPreview={() => setPreview(image)}
              onRemove={() => run(service.transaction.images.remove(draft.id, image.id))}
            />
          ))}
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        className="h-9 min-h-9 w-full rounded-none border border-border text-xs"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        <ImagePlus className="size-4" />
        {busy ? "Menyimpan…" : "Tambah gambar"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) void handleFiles(files);
        }}
      />
      {error === null ? null : <p className="text-[10px] text-destructive">{error}</p>}

      <PhoneSheet
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        title="Gambar nota"
        description="Pratinjau gambar nota."
      >
        {preview === null ? null : <FullImage image={preview} />}
      </PhoneSheet>
    </div>
  );
}

function ImageRow({
  image,
  onPreview,
  onRemove,
}: {
  image: DraftImage;
  onPreview: () => void;
  onRemove: () => void;
}) {
  const url = useImageUrl(image.name, image.mime);
  return (
    <div className="flex items-center gap-1.5 rounded-none border border-border bg-background p-1.5">
      <button
        type="button"
        onClick={onPreview}
        aria-label="Lihat gambar"
        className="size-11 shrink-0 overflow-hidden rounded-none border border-border bg-muted"
      >
        {url !== null ? <img src={url} alt="" className="size-full object-cover" /> : null}
      </button>
      <Button
        type="button"
        variant="outline"
        className="h-8 min-h-8 shrink-0 rounded-none border border-destructive px-2 text-xs text-destructive"
        aria-label="Hapus gambar"
        title="Hapus gambar"
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
        <span>Hapus</span>
      </Button>
    </div>
  );
}

function FullImage({ image }: { image: DraftImage }) {
  const url = useImageUrl(image.name, image.mime);
  return url !== null ? (
    <img src={url} alt="" className="max-h-[70vh] w-full object-contain" />
  ) : null;
}

/** Records the whole purchase as debt (Kredit) after a phone confirmation. */
export function PhoneKreditButton({
  onCredit,
  disabled,
}: {
  onCredit: () => Promise<string | null>;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    const failure = await onCredit();
    setBusy(false);
    if (failure !== null) {
      setError(failure);
      return;
    }
    setOpen(false);
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant="outline"
          className="h-9 min-h-9 w-full rounded-none border border-border text-xs"
          disabled={disabled}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          Kredit
        </Button>
        <p className="text-[10px] text-muted-foreground">
          Catat seluruh pembelian sebagai utang tanpa pembayaran sekarang.
        </p>
      </div>
      <PhoneSheet
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setOpen(next);
          if (next) setError(null);
        }}
        title={<span className="text-sm">Catat sebagai utang?</span>}
        description="Tidak ada pembayaran yang dicatat. Pembelian ini masuk sebagai utang dan dibayar lewat halaman Utang."
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 min-h-10 rounded-none border border-border text-xs"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-10 min-h-10 rounded-none border border-destructive text-xs"
              disabled={busy}
              onClick={() => void confirm()}
            >
              {busy ? "Menyimpan..." : "Kredit"}
            </Button>
          </div>
        }
      >
        {error === null ? (
          <p className="text-sm text-muted-foreground">
            Kredit tidak mencatat pembayaran; seluruh nilai pembelian menjadi utang.
          </p>
        ) : (
          <TextError>{error}</TextError>
        )}
      </PhoneSheet>
    </>
  );
}
