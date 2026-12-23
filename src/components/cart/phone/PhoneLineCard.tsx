import { useEffect, useRef, useState } from "react";
import { ChevronRight, Maximize2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { InputCurrency } from "~/components/ui/input-currency";
import { InputPercent } from "~/components/ui/input-percent";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneConfirmSheet } from "./PhoneCheckout";
import { useInertApp } from "~/components/cart/use-inert-app";
import type { PhonePeekTarget } from "./PhoneProductPeek";
import { useImageUrl } from "~/hooks/use-image";
import { generateId } from "~/lib/random";
import { lineDiscountTotal, lineGrandTotal, recalcDiscounts } from "~/lib/purchase";
import { rupiah } from "~/components/cart/util-rupiah";
import { listingInitials } from "~/components/cart/listing-initials";
import type { DiscountKind, DiscountLine, Line } from "~/components/cart/types";
import type { LineIssue } from "~/components/cart/code-issues";
import {
  PhoneCurrencyField,
  PhoneNumberField,
  PhoneQuantityStepper,
  PhoneTextField,
} from "./PhoneFields";

const KIND_LABELS: Record<DiscountKind, string> = {
  number: "Angka",
  percent: "Persen",
  pcs: "PCS",
};

function blankDiscount(): DiscountLine {
  return { id: generateId(), value: 0, kind: "percent", eff: 0, total: 0 };
}

/** Keep exactly one empty trailing line at the end of a discount stack. */
function normalizeDiscounts(lines: DiscountLine[]): DiscountLine[] {
  let end = lines.length;
  while (end > 0 && lines[end - 1]?.value === 0) end--;
  const trailing = lines[end];
  return [...lines.slice(0, end), trailing ?? blankDiscount()];
}

function LineIssues({ issue }: { issue?: LineIssue }) {
  if (issue === undefined) return null;
  const errors: string[] = [];
  const warnings: string[] = [];
  if (issue.name === true) errors.push("Nama barang harus diisi");
  if (issue.unit === true) errors.push("Satuan minimal 1");
  if (issue.discount === true) errors.push("Diskon melebihi harga barang");
  if (issue.code !== undefined) {
    for (const message of issue.code.messages) {
      if (issue.code.tone === "error") errors.push(message.text);
      else warnings.push(message.text);
    }
  }
  if (errors.length === 0 && warnings.length === 0) return null;
  return (
    <ul className="flex flex-col gap-0.5 text-[10px]">
      {errors.map((message) => (
        <li key={message} className="text-destructive">
          {message}
        </li>
      ))}
      {warnings.map((message) => (
        <li key={message} className="text-amber-600 dark:text-amber-400">
          {message}
        </li>
      ))}
    </ul>
  );
}

/**
 * One phone cart line: a flat card with the goods' name/meta, edit and delete
 * actions, the qty stepper and its money readout. Editing opens the bottom
 * sheet where every field of the line can be changed; the discount stack is a
 * sub-view in that same drawer.
 */
export function PhoneLineCard({
  mode,
  line,
  number,
  fix = 0,
  issue,
  onChange,
  onRemove,
  onPeek,
}: {
  mode: "sale" | "purchase";
  line: Line;
  number: number;
  fix?: number;
  issue?: LineIssue;
  onChange: (patch: Partial<Line>) => void;
  onRemove: () => void;
  onPeek?: (target: PhonePeekTarget) => void;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const [view, setView] = useState<"edit" | "discount">("edit");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const entryRef = useRef<HTMLButtonElement>(null);
  const trashRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnToEditRef = useRef(false);
  const restoreFocusRef = useRef(false);
  useInertApp(confirmOpen);
  const coverUrl = useImageUrl(line.cover?.name ?? null, line.cover?.mime ?? null);
  const grandTotal = lineGrandTotal(line);
  const discountTotal = lineDiscountTotal(line);
  const hasActiveDiscount = discountTotal.gt(0);
  const priceLabel = mode === "sale" ? "Harga Jual" : "Harga Beli";
  const meta =
    mode === "purchase"
      ? `Satuan ×${line.unit} · ${line.code.trim() === "" ? "tanpa kode" : `Kode ${line.code}`}`
      : line.code.trim() === ""
        ? "Tanpa kode"
        : `Kode ${line.code}`;
  const summaryMeta = line.code.trim() === "" ? "Tanpa kode" : `Kode ${line.code}`;
  const displayName = line.name.trim() === "" ? "Barang tanpa nama" : line.name;
  const peekBase = {
    productId: line.productId ?? null,
    listingId: line.listingId ?? null,
    cover: line.cover ?? null,
    name: displayName,
    combo: null,
  };
  const canPeekImage =
    onPeek !== undefined &&
    (line.productId != null || line.listingId != null || line.cover != null);
  const canPeekDetail =
    onPeek !== undefined && (line.productId != null || line.listingId != null);
  const preview =
    coverUrl !== null ? (
      <img src={coverUrl} alt="" className="size-full object-cover" />
    ) : (
      <span className="text-base font-semibold tracking-wide text-muted-foreground select-none">
        {listingInitials(line.name)}
      </span>
    );

  useEffect(() => {
    if (view !== "edit" || !returnToEditRef.current) return;
    returnToEditRef.current = false;
    entryRef.current?.focus();
  }, [view]);

  useEffect(() => {
    if (confirmOpen || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    trashRef.current?.focus();
  }, [confirmOpen]);

  function ensureDiscounts() {
    const normalized = normalizeDiscounts(line.discounts);
    const same =
      normalized.length === line.discounts.length &&
      normalized.every((discount, index) => {
        const current = line.discounts[index];
        return (
          current !== undefined &&
          current.id === discount.id &&
          current.kind === discount.kind &&
          current.value === discount.value
        );
      });
    if (!same) onChange({ discounts: recalcDiscounts(line.price, line.qty, normalized) });
  }

  function openEditSheet() {
    setView("edit");
    setEditOpen(true);
  }

  function openDiscountView() {
    ensureDiscounts();
    setView("discount");
  }

  function openDiscountSheet() {
    ensureDiscounts();
    setView("discount");
    setEditOpen(true);
  }

  function backToEdit() {
    returnToEditRef.current = true;
    setView("edit");
  }

  function closeSheet(next: boolean) {
    setEditOpen(next);
    if (!next) {
      setView("edit");
      returnToEditRef.current = false;
    }
  }

  function handleConfirmOpenChange(next: boolean) {
    if (next) {
      setConfirmOpen(true);
      return;
    }
    restoreFocusRef.current = true;
    setConfirmOpen(false);
  }

  function confirmRemove() {
    restoreFocusRef.current = false;
    setConfirmOpen(false);
    onRemove();
  }

  return (
    <>
      <article
        aria-label={`Baris ${number}: ${line.name.trim() === "" ? "Barang" : line.name}`}
        className="flex gap-2 rounded-none border border-border bg-card p-2 text-card-foreground"
      >
        {canPeekImage ? (
          <button
            type="button"
            aria-label={`Lihat gambar ${displayName}`}
            onClick={() => onPeek?.({ ...peekBase, tab: "gambar" })}
            className="relative flex size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-none border border-border bg-muted/40 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {preview}
            {line.cover != null ? (
              <span
                aria-hidden="true"
                className="absolute right-0 bottom-0 flex size-4 items-center justify-center bg-foreground text-background"
              >
                <Maximize2 className="size-2.5" />
              </span>
            ) : null}
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="flex size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-none border border-border bg-muted/40"
          >
            {preview}
          </span>
        )}
        <div className="flex min-h-[72px] min-w-0 flex-1 flex-col justify-between gap-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {canPeekDetail ? (
                <button
                  type="button"
                  aria-label={`Lihat detail ${displayName}`}
                  onClick={() => onPeek?.({ ...peekBase, tab: "detail" })}
                  className="flex min-w-0 flex-col items-start gap-0.5 text-left transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="flex min-w-0 max-w-full items-center gap-0.5">
                    <span className="truncate text-[13px] leading-tight font-medium">
                      {displayName}
                    </span>
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </span>
                  <span className="w-full truncate text-[10px] leading-tight text-muted-foreground">
                    {meta}
                  </span>
                </button>
              ) : (
                <>
                  <h3 className="truncate text-[13px] leading-tight font-medium">
                    {displayName}
                  </h3>
                  <p className="truncate text-[10px] leading-tight text-muted-foreground">
                    {meta}
                  </p>
                </>
              )}
              <LineIssues issue={issue} />
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 rounded-none border border-border"
                aria-label={`Ubah baris ${number}`}
                title="Ubah baris"
                onClick={openEditSheet}
              >
                <Pencil className="size-4" />
              </Button>
              <Button
                ref={trashRef}
                type="button"
                variant="outline"
                size="icon"
                className="size-8 rounded-none border border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                aria-label={`Hapus baris ${number}`}
                title="Hapus baris"
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>

          <div className="flex items-end justify-between gap-2">
            <PhoneQuantityStepper
              value={line.qty}
              min={0}
              ariaLabel={`Baris ${number}`}
              compact
              className="h-8 w-[104px]"
              onValueChange={(qty) => onChange({ qty })}
            />
            <div className="flex min-w-0 flex-col items-end gap-0.5 text-right">
              <span className="text-[10px] leading-none text-muted-foreground select-none">
                Subtotal
              </span>
              <span className="text-sm leading-tight font-semibold tabular-nums">
                {rupiah(grandTotal, fix)}
              </span>
              {discountTotal.gt(0) ? (
                <span className="text-[10px] leading-tight text-muted-foreground tabular-nums">
                  Diskon -{rupiah(discountTotal, fix)}
                </span>
              ) : null}
            </div>
          </div>

          {mode === "purchase" ? (
            <div className="flex flex-col gap-2 pt-0.5">
              <PhoneCurrencyField
                label={priceLabel}
                value={line.price}
                compact
                controlClassName="h-10"
                onValueChange={(price) => onChange({ price })}
              />
              <button
                type="button"
                onClick={openDiscountSheet}
                className="flex h-10 min-h-10 w-full items-center justify-center gap-1 rounded-none border border-border bg-background text-xs text-primary transition-colors hover:bg-accent"
              >
                {hasActiveDiscount ? (
                  <span className="tabular-nums text-foreground">
                    Diskon -{rupiah(discountTotal, fix)}
                  </span>
                ) : (
                  <>
                    <Plus className="size-4" />
                    Tambah diskon
                  </>
                )}
              </button>
            </div>
          ) : null}
        </div>
      </article>

      <PhoneSheet
        open={editOpen}
        onOpenChange={closeSheet}
        title={<span className="text-sm">{view === "discount" ? "Diskon" : "Ubah baris"}</span>}
        description={line.name.trim() === "" ? `Baris ${number}` : line.name}
        onBack={view === "discount" ? backToEdit : undefined}
        backLabel="Kembali ke ubah baris"
        swipeToClose
        bodyClassName="gap-2 p-2.5"
        footer={
          view === "discount" ? (
            <div className="-mx-2 grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 min-h-10 rounded-none border border-border text-xs"
                onClick={backToEdit}
              >
                Kembali
              </Button>
              <Button
                type="button"
                className="h-10 min-h-10 rounded-none border border-foreground bg-foreground text-xs text-background hover:bg-foreground/90"
                onClick={() => closeSheet(false)}
              >
                Selesai
              </Button>
            </div>
          ) : (
            <div className="-mx-2 grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 min-h-10 rounded-none border border-border text-xs"
                onClick={() => closeSheet(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                className="h-10 min-h-10 rounded-none border border-foreground bg-foreground text-xs text-background hover:bg-foreground/90"
                onClick={() => closeSheet(false)}
              >
                Simpan
              </Button>
            </div>
          )
        }
      >
        {view === "discount" ? (
          <DiscountEditor
            line={line}
            fix={fix}
            onChange={(discounts) => onChange({ discounts })}
          />
        ) : (
          <div className="flex flex-col gap-2">
            <PhoneTextField
              label="Nama"
              value={line.name}
              placeholder="Nama barang"
              compact
              onCommit={(name) => onChange({ name })}
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] leading-none text-muted-foreground select-none">
                Kuantitas
              </span>
              <PhoneQuantityStepper
                value={line.qty}
                min={0}
                ariaLabel="Ubah baris"
                compact
                className="h-9"
                onValueChange={(qty) => onChange({ qty })}
              />
            </div>
            <PhoneCurrencyField
              label={priceLabel}
              value={line.price}
              compact
              onValueChange={(price) => onChange({ price })}
            />
            <PhoneTextField
              label="Kode"
              value={line.code}
              placeholder="Kode barang"
              compact
              onCommit={(code) => onChange({ code })}
            />
            <PhoneNumberField
              label="Satuan"
              value={line.unit}
              placeholder="1"
              compact
              inputClassName="text-left"
              onValueChange={(unit) => onChange({ unit })}
            />
            <span className="-mt-1 text-[10px] text-muted-foreground">
              Jumlah isi per satuan (×{line.unit}).
            </span>

            <div className="flex flex-col gap-0.5">
              {!hasActiveDiscount ? (
                <span className="text-[10px] leading-none text-muted-foreground select-none">
                  Diskon
                </span>
              ) : null}
              <button
                ref={entryRef}
                type="button"
                onClick={openDiscountView}
                className="flex h-10 min-h-10 w-full items-center justify-between gap-2 rounded-none border border-border bg-background px-2 text-xs text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {hasActiveDiscount ? (
                  <>
                    <span className="min-w-0 truncate">Diskon</span>
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="truncate tabular-nums text-muted-foreground">
                        -{rupiah(discountTotal, fix)}
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-1">
                      <Plus className="size-4" />
                      Tambah diskon
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-col gap-1 pt-0.5">
              <Button
                type="button"
                variant="outline"
                className="h-10 min-h-10 w-full rounded-none border border-destructive text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  closeSheet(false);
                  onRemove();
                }}
              >
                <Trash2 className="size-4" />
                Hapus baris
              </Button>
              <p className="text-[10px] text-muted-foreground">Baris akan dihapus dari keranjang.</p>
            </div>
          </div>
        )}
      </PhoneSheet>

      <PhoneConfirmSheet
        open={confirmOpen}
        onOpenChange={handleConfirmOpenChange}
        title={<span className="text-[15px] font-semibold">Hapus barang?</span>}
        description={<span className="text-[11px]">Konfirmasi sebelum menghapus</span>}
        icon={
          <span className="flex size-10 shrink-0 items-center justify-center rounded-none border border-destructive bg-destructive/5 text-destructive">
            <Trash2 className="size-4" />
          </span>
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        swipeToClose
        cancelRef={cancelRef}
        onConfirm={confirmRemove}
      >
        <div className="flex flex-col gap-2">
          <p className="text-xs">Barang ini akan dihapus dari keranjang.</p>
          <div className="flex items-center gap-2 rounded-none border border-border bg-background p-2">
            <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-none border border-border bg-muted/40">
              {preview}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-xs font-medium">{displayName}</span>
              <span className="truncate text-[10px] leading-tight text-muted-foreground">
                {summaryMeta}
              </span>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
              <span className="text-xs font-semibold tabular-nums">
                {rupiah(grandTotal, fix)}
              </span>
              <span className="text-[10px] leading-tight text-muted-foreground tabular-nums">
                {line.qty} barang
              </span>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">Tindakan ini tidak bisa dibatalkan.</p>
        </div>
      </PhoneConfirmSheet>
    </>
  );
}

function DiscountEditor({
  line,
  fix,
  onChange,
}: {
  line: Line;
  fix: number;
  onChange: (discounts: DiscountLine[]) => void;
}) {
  const normalized = normalizeDiscounts(line.discounts);
  const canDelete = normalized.some((discount) => discount.value > 0);

  function commit(next: DiscountLine[]) {
    onChange(recalcDiscounts(line.price, line.qty, normalizeDiscounts(next)));
  }

  function clampValue(index: number, kind: DiscountKind, value: number): number {
    if (kind === "percent") return Math.min(Math.max(value, 0), 100);
    if (kind === "pcs") return Math.min(Math.max(value, 0), Math.max(line.qty, 0));
    const takenByOthers = normalized.reduce(
      (total, discount, i) => (i === index ? total : total + discount.eff),
      0,
    );
    const left = Math.max(line.price * line.qty - takenByOthers, 0);
    return Math.min(Math.max(value, 0), left);
  }

  function patchDiscount(index: number, patch: Partial<DiscountLine>) {
    const kind = patch.kind ?? normalized[index]?.kind ?? "percent";
    const rawValue = patch.value ?? normalized[index]?.value ?? 0;
    const value = clampValue(index, kind, rawValue);
    commit(
      normalized.map((discount, i) =>
        i === index ? { ...discount, ...patch, kind, value } : discount,
      ),
    );
  }

  function removeDiscount(index: number) {
    const next = normalized.filter((_, i) => i !== index);
    commit(next.length === 0 ? [blankDiscount()] : next);
  }

  return (
    <div className="flex flex-col gap-1.5">
      {normalized.map((discount, index) => {
        const isAddCard = index === normalized.length - 1 && discount.value === 0;
        return (
          <div
            key={discount.id}
            role="group"
            aria-label={isAddCard ? "Tambah diskon" : `Diskon ${index + 1}`}
            className="flex flex-col gap-1.5 rounded-none border border-border bg-background p-2"
          >
            <div className="flex items-center justify-between gap-2">
              {isAddCard ? (
                <span className="flex items-center gap-1 text-xs font-semibold text-primary select-none">
                  <Plus className="size-4" />
                  Tambah diskon
                </span>
              ) : (
                <>
                  <span className="text-xs font-medium select-none">Diskon {index + 1}</span>
                  <div className="flex items-center gap-1.5">
                    {discount.eff > 0 ? (
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        -{rupiah(discount.eff, fix)}
                      </span>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-8 rounded-none border border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Hapus diskon ${index + 1}`}
                      title="Hapus diskon"
                      disabled={!canDelete}
                      onClick={() => removeDiscount(index)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </>
              )}
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] leading-none text-muted-foreground select-none">
                Nilai diskon
              </span>
              <div className="flex h-9 min-w-0 items-center rounded-none border border-border bg-background px-2">
                {discount.kind === "number" ? (
                  <InputCurrency
                    aria-label={`Nilai diskon ${index + 1}`}
                    value={discount.value}
                    placeholder="0"
                    onValueChange={(value) => patchDiscount(index, { value })}
                    className="text-sm"
                  />
                ) : discount.kind === "percent" ? (
                  <InputPercent
                    aria-label={`Nilai diskon ${index + 1}`}
                    value={discount.value}
                    min={0}
                    max={100}
                    placeholder="0"
                    onValueChange={(value) => patchDiscount(index, { value })}
                    className="text-sm"
                  />
                ) : (
                  <Input
                    aria-label={`Nilai diskon ${index + 1}`}
                    inputMode="numeric"
                    value={discount.value === 0 ? "" : String(discount.value)}
                    placeholder="0"
                    onChange={(event) =>
                      patchDiscount(index, {
                        value: Number(event.currentTarget.value.replace(/\D/g, "")) || 0,
                      })
                    }
                    className="h-auto border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
                  />
                )}
              </div>
            </div>
            <label className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[10px] leading-none text-muted-foreground select-none">
                Jenis
              </span>
              <Select
                value={discount.kind}
                onValueChange={(kind) => patchDiscount(index, { kind: kind as DiscountKind })}
              >
                <SelectTrigger
                  aria-label={`Jenis diskon ${index + 1}`}
                  className="h-9 w-full min-w-0 rounded-none border border-border bg-background px-2 text-sm"
                >
                  <SelectValue>{KIND_LABELS[discount.kind]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="number">Angka</SelectItem>
                    <SelectItem value="percent">Persen</SelectItem>
                    <SelectItem value="pcs">PCS</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </label>
          </div>
        );
      })}
      <div className="flex flex-col gap-0.5">
        <p className="text-[10px] text-muted-foreground">
          Isi baris kosong untuk menambah diskon berikutnya.
        </p>
        <p className="text-[10px] text-muted-foreground">
          Diskon dihitung berurutan dari harga jual.
        </p>
      </div>
    </div>
  );
}
