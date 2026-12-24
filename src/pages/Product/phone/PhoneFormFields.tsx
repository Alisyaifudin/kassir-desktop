import { useMemo, useState } from "react";
import { HelpCircle, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Combobox, type ComboboxOption } from "~/components/ui/combobox";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Textarea } from "~/components/ui/textarea";
import { NumberField } from "~/components/NumberField";
import { TextError } from "~/components/TextError";
import { Spinner } from "~/components/Spinner";
import { getProductKind } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { rupiah } from "~/components/cart/util-rupiah";
import { pageData as categoryData } from "~/pages/Category/data";
import { service } from "~/services";
import type { Category } from "~/services/category";
import {
  isSingleListing,
  LISTING_KIND_SUGGESTIONS,
  parseNumber,
  type ListingDraft,
  type StockDraft,
} from "../Form/types";
import type { ProductFormController } from "../Form/useProductForm";
import { PhoneField, PhoneHelpSheet, PhoneIconButton, PhoneSection } from "./ui";

const KIND_OPTIONS: ComboboxOption[] = LISTING_KIND_SUGGESTIONS.map((kind) => ({
  value: kind,
  label: getProductKind(kind),
}));

export function PhoneProductFields({
  form,
  disabled,
  lockedStockKeys,
  onAdjustValue,
  onRemoveStock,
  onRecalculate,
  recalculating = false,
}: {
  form: ProductFormController;
  disabled?: boolean;
  lockedStockKeys?: Set<string>;
  onAdjustValue?: (stock: StockDraft, index: number) => void;
  onRemoveStock?: (stock: StockDraft) => void;
  onRecalculate?: () => void;
  recalculating?: boolean;
}) {
  const { draft, errors } = form;
  const [listingHelp, setListingHelp] = useState(false);
  const [stockHelp, setStockHelp] = useState(false);
  const single = isSingleListing(draft.listings);
  const totalStock = draft.stocks.reduce((sum, stock) => sum + parseNumber(stock.value), 0);
  const totalValue = draft.stocks.reduce(
    (sum, stock) => sum + parseNumber(stock.value) * parseNumber(stock.capital),
    0,
  );
  const average = totalStock > 0 ? totalValue / totalStock : 0;
  const exampleListing = draft.listings[0];
  const exampleName = draft.name.trim() !== "" ? draft.name.trim() : "Kopi Susu 6 Botol";
  const examplePrice = exampleListing === undefined ? 18000 : parseNumber(exampleListing.price);

  return (
    <div className="flex flex-col divide-y-2 divide-foreground">
      <PhoneSection title="Informasi produk">
        <PhoneField label="Nama produk" htmlFor="phone-product-name" error={errors.name}>
          <Input
            id="phone-product-name"
            value={draft.name}
            disabled={disabled}
            onChange={(event) => form.setName(event.currentTarget.value)}
            placeholder="cth. Kopi Arabika 1kg"
            className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
          />
        </PhoneField>
        <PhoneField label="Catatan" htmlFor="phone-product-note">
          <Textarea
            id="phone-product-note"
            value={draft.note}
            disabled={disabled}
            onChange={(event) => form.setNote(event.currentTarget.value)}
            placeholder="Opsional"
            rows={2}
            className="min-h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
          />
        </PhoneField>
      </PhoneSection>

      <PhoneSection
        title="Listing"
        action={
          <>
            <PhoneIconButton
              label="Info Listing"
              className="border-0"
              onClick={() => setListingHelp(true)}
            >
              <HelpCircle className="size-5" />
            </PhoneIconButton>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-1 rounded-none border border-border px-3 text-sm shadow-none"
              disabled={disabled}
              onClick={form.addListing}
            >
              <Plus className="size-4" /> Tambah
            </Button>
          </>
        }
      >
        {single ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Nama listing:{" "}
              <span className="font-medium text-foreground">
                {draft.name.trim() === "" ? "—" : draft.name.trim()}
              </span>
            </p>
            <ListingInputs
              listing={draft.listings[0]!}
              error={errors.listingErrors?.[draft.listings[0]!.key]}
              disabled={disabled}
              showName={false}
              onChange={(patch) => form.updateListing(draft.listings[0]!.key, patch)}
            />
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {draft.listings.map((listing, index) => (
              <div key={listing.key} className="flex flex-col gap-3 py-3 first:pt-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-muted-foreground">
                    Listing {index + 1}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 gap-1.5 rounded-none border border-destructive/30 px-3 text-sm text-destructive shadow-none hover:bg-destructive/10 hover:text-destructive"
                    disabled={disabled || draft.listings.length <= 1}
                    onClick={() => form.removeListing(listing.key)}
                    aria-label="Hapus listing"
                  >
                    <Trash2 className="size-4" /> Hapus listing
                  </Button>
                </div>
                <ListingInputs
                  listing={listing}
                  error={errors.listingErrors?.[listing.key]}
                  disabled={disabled}
                  showName
                  onChange={(patch) => form.updateListing(listing.key, patch)}
                />
              </div>
            ))}
          </div>
        )}
        {errors.listings === undefined ? null : <p className="text-xs text-destructive">{errors.listings}</p>}
      </PhoneSection>

      <PhoneSection
        title="Stok"
        action={
          <PhoneIconButton label="Info Stok" className="border-0" onClick={() => setStockHelp(true)}>
            <HelpCircle className="size-5" />
          </PhoneIconButton>
        }
      >
        <div
          className={cn(
            "grid gap-2",
            onRecalculate !== undefined ? "grid-cols-2" : "grid-cols-1",
          )}
        >
          {onRecalculate === undefined ? null : (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 h-11 min-w-0 gap-1 rounded-none border border-border px-3 text-sm shadow-none"
              disabled={disabled || recalculating}
              title="Hitung ulang stok dari seluruh riwayat produk"
              onClick={onRecalculate}
            >
              <RefreshCw className={cn("size-4 shrink-0", recalculating && "animate-spin")} />
              <span className="truncate">Kalkulasi ulang</span>
              <Spinner when={recalculating} />
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11 h-11 min-w-0 gap-1 rounded-none border border-border px-3 text-sm shadow-none"
            disabled={disabled}
            onClick={form.addStock}
          >
            <Plus className="size-4 shrink-0" /> Tambah lot
          </Button>
        </div>
        <div className="flex flex-col divide-y divide-border">
        {draft.stocks.map((stock, index) => {
          const persisted = lockedStockKeys?.has(stock.key) ?? false;
          const canRemove = persisted
            ? (lockedStockKeys?.size ?? 0) > 1 &&
              draft.stocks.length > 1 &&
              parseNumber(stock.value) === 0
            : draft.stocks.length > 1;
          const stockError = errors.stockErrors?.[stock.key];
          return (
            <div key={stock.key} className="flex flex-col gap-3 py-3 first:pt-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  {draft.stocks.length > 1 ? `Lot ${index + 1}` : "Lot stok"}
                </span>
                {draft.stocks.length > 1 ? (
                  <PhoneIconButton
                    label="Hapus lot"
                    className="size-10 border-destructive/30 text-destructive"
                    disabled={disabled || !canRemove}
                    onClick={() => (persisted ? onRemoveStock?.(stock) : form.removeStock(stock.key))}
                  >
                    <Trash2 className="size-5" />
                  </PhoneIconButton>
                ) : null}
              </div>
              <PhoneField
                label={draft.stocks.length > 1 ? `Jumlah lot ${index + 1} (pcs)` : "Jumlah"}
                error={stockError?.value}
              >
                {persisted && onAdjustValue !== undefined ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onAdjustValue(stock, index)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-none border border-border bg-background px-3 text-left text-base tabular-nums transition-colors hover:bg-accent disabled:opacity-50"
                  >
                    <span>{parseNumber(stock.value).toLocaleString("id-ID")}</span>
                    <span className="text-xs text-muted-foreground">Sesuaikan</span>
                  </button>
                ) : (
                  <NumberField
                    value={stock.value}
                    disabled={disabled}
                    onValueChange={(value) => form.updateStock(stock.key, { value })}
                    placeholder="0"
                    className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
                  />
                )}
              </PhoneField>
              <PhoneField label="Modal / pcs" error={stockError?.capital}>
                <RupiahInput
                  value={stock.capital}
                  disabled={disabled}
                  onChange={(capital) => form.updateStock(stock.key, { capital })}
                />
              </PhoneField>
            </div>
          );
        })}
        </div>
        {errors.stocks === undefined ? null : (
          <p className="text-xs text-destructive">{errors.stocks}</p>
        )}
        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground tabular-nums">
          <p>
            Total {totalStock.toLocaleString("id-ID")} pcs · Rata-rata modal{" "}
            {average.toLocaleString("id-ID", { maximumFractionDigits: 2 })}
          </p>
          {totalValue > 0 ? <p>Nilai {rupiah(totalValue)}</p> : null}
        </div>
      </PhoneSection>

      <PhoneSection title="Kategori">
        <categoryData.Provider sources={{ categories: service.category.get.changes }}>
          <categoryData.Gate
            keys={["categories"]}
            delay={0}
            pulse={<Skeleton className="h-11 w-full rounded-none" />}
            error={() => <p className="text-xs text-destructive">Kategori gagal dimuat.</p>}
          >
            {({ categories }) => (
              <PhoneCategoryPicker form={form} categories={categories} disabled={disabled} />
            )}
          </categoryData.Gate>
        </categoryData.Provider>
      </PhoneSection>

      <PhoneSection
        title="Nama Alternatif"
        action={
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1 rounded-none border border-border px-3 text-sm shadow-none"
            disabled={disabled}
            onClick={form.addProductName}
          >
            <Plus className="size-4" /> Tambah
          </Button>
        }
      >
        {draft.productNames.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada nama alternatif.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {draft.productNames.map((name) => (
              <div key={name.key} className="flex items-end gap-2 py-3 first:pt-0">
                <PhoneField
                  label="Nama"
                  error={errors.productNameErrors?.[name.key]?.value}
                  className="flex-1"
                >
                  <Input
                    value={name.value}
                    disabled={disabled}
                    onChange={(event) =>
                      form.updateProductName(name.key, { value: event.currentTarget.value })
                    }
                    placeholder="cth. Kopi Gayo"
                    className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
                  />
                </PhoneField>
                <PhoneIconButton
                  label="Hapus nama alternatif"
                  className="border-destructive/30 text-destructive"
                  disabled={disabled}
                  onClick={() => form.removeProductName(name.key)}
                >
                  <Trash2 className="size-5" />
                </PhoneIconButton>
              </div>
            ))}
          </div>
        )}
      </PhoneSection>

      <PhoneSection
        title="Properti"
        action={
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-1 rounded-none border border-border px-3 text-sm shadow-none"
            disabled={disabled}
            onClick={form.addProperty}
          >
            <Plus className="size-4" /> Tambah
          </Button>
        }
      >
        {draft.properties.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada properti.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            {draft.properties.map((property, index) => (
              <div key={property.key} className="flex flex-col gap-3 py-3 first:pt-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-muted-foreground">
                    Properti {index + 1}
                  </span>
                  <PhoneIconButton
                    label="Hapus properti"
                    className="border-destructive/30 text-destructive"
                    disabled={disabled}
                    onClick={() => form.removeProperty(property.key)}
                  >
                    <Trash2 className="size-5" />
                  </PhoneIconButton>
                </div>
                <PhoneField label="Kunci" error={errors.propertyErrors?.[property.key]?.name}>
                  <Input
                    value={property.name}
                    disabled={disabled}
                    onChange={(event) =>
                      form.updateProperty(property.key, { name: event.currentTarget.value })
                    }
                    placeholder="cth. asal"
                    className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
                  />
                </PhoneField>
                <PhoneField label="Nilai">
                  <Input
                    value={property.value}
                    disabled={disabled}
                    onChange={(event) =>
                      form.updateProperty(property.key, { value: event.currentTarget.value })
                    }
                    placeholder="cth. Gayo"
                    className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
                  />
                </PhoneField>
              </div>
            ))}
          </div>
        )}
      </PhoneSection>

      <PhoneHelpSheet open={listingHelp} onOpenChange={setListingHelp} title="Info Listing">
        <p>
          Nama listing mengikuti nama produk. Klik Tambah untuk menambah harga atau satuan lain.
        </p>
        <div className="rounded-none border border-border bg-primary/5 p-3 text-xs">
          <p className="text-primary">Contoh</p>
          <p className="mt-1 break-words text-foreground">
            {exampleName} · {rupiah(examplePrice)}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          Bisa lebih dari satu listing untuk varian berbeda.
        </p>
      </PhoneHelpSheet>

      <PhoneHelpSheet open={stockHelp} onOpenChange={setStockHelp} title="Info Stok">
        <p>
          Minimal satu lot. Setiap lot punya jumlah dan modal per pcs sendiri. Klik jumlah pada lot
          tersimpan untuk menambah atau mengurangi stok.
        </p>
        <div className="rounded-none border border-border bg-primary/5 p-3 text-xs text-primary">
          Stok = total jumlah semua lot tersimpan.
        </div>
      </PhoneHelpSheet>
    </div>
  );
}

function ListingInputs({
  listing,
  error,
  disabled,
  showName,
  onChange,
}: {
  listing: ListingDraft;
  error: { name?: string; price?: string; unit?: string } | undefined;
  disabled?: boolean;
  showName: boolean;
  onChange: (patch: Partial<ListingDraft>) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {showName ? (
        <PhoneField label="Nama" error={error?.name}>
          <Input
            value={listing.name}
            disabled={disabled}
            onChange={(event) => onChange({ name: event.currentTarget.value })}
            placeholder="cth. Eceran"
            className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
          />
        </PhoneField>
      ) : null}
      <PhoneField label="Harga" error={error?.price}>
        <RupiahNumber
          value={listing.price}
          disabled={disabled}
          onChange={(price) => onChange({ price })}
          placeholder="0"
        />
      </PhoneField>
      <PhoneField label="Satuan (× pcs)" error={error?.unit} hint="1 = 1 pcs, 12 = 1 lusin">
        <div className="flex min-h-11 w-full items-center gap-2 rounded-none border border-border bg-background px-3 shadow-none focus-within:ring-1 focus-within:ring-ring">
          <Input
            type="number"
            min={1}
            step={1}
            value={listing.unit}
            disabled={disabled}
            onChange={(event) => onChange({ unit: event.currentTarget.value })}
            className="h-11 min-w-0 flex-1 border-0 px-0 shadow-none focus-visible:ring-0"
          />
          <span className="shrink-0 text-xs text-muted-foreground">× pcs</span>
        </div>
      </PhoneField>
      {showName ? (
        <PhoneField label="Jenis" hint="Bebas dikosongkan">
          <Combobox
            value={listing.kind}
            disabled={disabled}
            onValueChange={(kind) => onChange({ kind })}
            options={KIND_OPTIONS}
            placeholder="cth. Ecer, karton"
            aria-label="Jenis listing"
            className="h-11 rounded-none border border-border bg-background shadow-none"
          />
        </PhoneField>
      ) : null}
      <PhoneField label="Kode" hint="Unik; kosongkan bila tanpa kode">
        <Input
          value={listing.code}
          disabled={disabled}
          onChange={(event) => onChange({ code: event.currentTarget.value })}
          placeholder="Barcode / QR / SKU"
          className="h-11 w-full min-w-0 rounded-none border border-border bg-background shadow-none"
        />
      </PhoneField>
    </div>
  );
}

function RupiahInput({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex min-h-11 w-full min-w-0 items-center gap-1 rounded-none border border-border bg-background px-3 shadow-none focus-within:ring-1 focus-within:ring-ring">
      <span className="shrink-0 text-sm text-muted-foreground">Rp</span>
      <NumberField
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        placeholder="0"
        className="h-11 w-full min-w-0 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0"
      />
    </div>
  );
}

function RupiahNumber({
  value,
  disabled,
  onChange,
  placeholder,
}: {
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex min-h-11 w-full min-w-0 items-center gap-1 rounded-none border border-border bg-background px-3 shadow-none focus-within:ring-1 focus-within:ring-ring">
      <span className="shrink-0 text-sm text-muted-foreground">Rp</span>
      <NumberField
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        placeholder={placeholder}
        className="h-11 w-full min-w-0 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0"
      />
    </div>
  );
}

function PhoneCategoryPicker({
  form,
  categories,
  disabled,
}: {
  form: ProductFormController;
  categories: Category[];
  disabled?: boolean;
}) {
  const picked = form.draft.categories;
  const pending = form.draft.newCategories;
  const byId = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );
  const options = useMemo<ComboboxOption[]>(
    () =>
      categories
        .filter((category) => !picked.includes(category.id))
        .map((category) => ({ value: category.id, label: category.name })),
    [categories, picked],
  );
  const taken = useMemo(() => {
    const names = new Set(pending.map((name) => name.toLowerCase()));
    for (const id of picked) {
      const category = byId.get(id);
      if (category !== undefined) names.add(category.name.toLowerCase());
    }
    return names;
  }, [pending, picked, byId]);

  return (
    <div className="flex flex-col gap-2">
      {picked.length === 0 && pending.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2" aria-label="Kategori terpilih">
          {picked.map((id) => {
            const category = byId.get(id);
            if (category === undefined) return null;
            return (
              <li key={id}>
                <CategoryChip
                  name={category.name}
                  removeLabel={`Lepas kategori ${category.name}`}
                  disabled={disabled}
                  onRemove={() => form.removeCategory(id)}
                />
              </li>
            );
          })}
          {pending.map((name) => (
            <li key={`pending:${name}`}>
              <CategoryChip
                name={name}
                removeLabel={`Batalkan kategori baru ${name}`}
                disabled={disabled}
                pending
                onRemove={() => form.removeNewCategory(name)}
              />
            </li>
          ))}
        </ul>
      )}
      <Combobox
        value=""
        onValueChange={(id) => form.addCategory(id)}
        options={options}
        adder
        disabled={disabled}
        placeholder="Tambah kategori..."
        aria-label="Tambah kategori"
        emptyText="Tidak ada kategori lain"
        createLabel={(text) =>
          taken.has(text.toLowerCase()) ? null : `Tambahkan "${text}"`
        }
        onCreate={(name) => form.addNewCategory(name)}
        className="h-11 rounded-none border border-border bg-background shadow-none"
      />
    </div>
  );
}

function CategoryChip({
  name,
  removeLabel,
  disabled,
  pending = false,
  onRemove,
}: {
  name: string;
  removeLabel: string;
  disabled?: boolean;
  pending?: boolean;
  onRemove: () => void;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-11 max-w-full items-center gap-1 rounded-none border pl-2 pr-1 text-sm font-medium",
        pending
          ? "border-dashed border-primary/50 bg-primary/5 text-primary"
          : "border-primary/30 bg-primary/10 text-primary",
      )}
    >
      <span className="truncate">{name}</span>
      <button
        type="button"
        aria-label={removeLabel}
        disabled={disabled}
        onClick={onRemove}
        className="flex size-10 shrink-0 items-center justify-center rounded-none border-l border-primary/20 text-primary/70 transition-colors hover:bg-primary/15 hover:text-primary disabled:pointer-events-none disabled:opacity-50"
      >
        <X className="size-4" />
      </button>
    </span>
  );
}

export function PhoneFormError({ message }: { message: string | null | undefined }) {
  return <TextError className="px-1">{message}</TextError>;
}
