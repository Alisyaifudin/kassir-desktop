import { useEffect, useMemo, useState } from "react";
import { useBack } from "~/services/route/react";
import { Effect } from "effect";
import { toast } from "sonner";
import { Redo2, Undo2 } from "lucide-react";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { service } from "~/services";
import { useCan } from "~/hooks/use-user";
import type { CategoryDuplicateName, CategoryError } from "~/services/category";
import type {
  Listing,
  ListingInput,
  ProductDuplicateCode,
  ProductError,
  ProductFull,
  Stock,
} from "~/services/product";
import { categoryMessage } from "~/pages/Category/util-category";
import { draftFromProduct, parseNumber, toListingInput } from "../../Form/types";
import { useProductForm } from "../../Form/useProductForm";
import { CategoriesFields } from "../../Form/z-CategoriesFields";
import { Field } from "../../Form/z-Field";
import { INFO_LABELS, INFO_PLACEHOLDERS, InfoFields } from "../../Form/z-InfoFields";
import {
  ListingRowSkeleton,
  ListingsFields,
  listingsSection,
} from "../../Form/z-ListingsFields";
import { PendingInput, PendingTextarea } from "../../Form/z-Pending";
import {
  NAMES_SECTION,
  NameRowSkeleton,
  ProductNamesFields,
} from "../../Form/z-ProductNamesFields";
import {
  PROPERTIES_SECTION,
  PropertiesFields,
  PropertyRowSkeleton,
} from "../../Form/z-PropertiesFields";
import { FlatSectionSurface, Section, SectionAdd } from "../../Form/z-Section";
import { STOCKS_SECTION, StockRowSkeleton, StocksFields } from "../../Form/z-StocksFields";
import { ConfirmDelete } from "../z-ConfirmDelete";
import { StockAdjust } from "./z-StockAdjust";

type Op = Effect.Effect<
  unknown,
  ProductError | ProductDuplicateCode | CategoryError | CategoryDuplicateName
>;

/**
 * The sentence for whichever write failed.
 *
 * A category failure is worded by the Category page's own helper, so a taken name
 * reads the same here as it does there — the constraint is one constraint.
 */
function failureMessage(
  error: ProductError | ProductDuplicateCode | CategoryError | CategoryDuplicateName,
): string {
  if (error._tag === "ProductDuplicateCode") {
    return `Kode "${error.value}" sudah dipakai produk lain.`;
  }
  if (error._tag === "CategoryError" || error._tag === "CategoryDuplicateName") {
    return categoryMessage(error) ?? "Kategori gagal disimpan.";
  }
  return error.message;
}

function listingChanged(original: Listing, input: ListingInput): boolean {
  return (
    original.name !== input.name ||
    original.price !== input.price ||
    original.unit !== input.unit ||
    original.kind !== input.kind ||
    original.code !== input.code
  );
}

export function EditPane({ product }: { product: ProductFull }) {
  const form = useProductForm(draftFromProduct(product));
  const can = useCan();
  // The row is gone, so the screen it was on is gone: leaving is the stack's
  // pop, which also drops the deleted product instead of keeping it behind.
  const back = useBack("/products");
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [adjustLot, setAdjustLot] = useState<Stock | null>(null);
  // A stock adjustment is written the moment its dialog saves, so the form may
  // reach `Simpan` with nothing of its own left to write. Remember that a write
  // already landed, so `Simpan` answers for it instead of denying it.
  const [adjusted, setAdjusted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { undo, redo, canUndo, canRedo } = form;
  const busy = pending || deleting || recalculating;

  const lockedStockKeys = useMemo(
    () => new Set(product.stocks.map((stock) => stock.id)),
    [product.stocks],
  );

  // Stock adjustments save immediately, and a record commit from the till can
  // add a lot while this pane is open, so the persisted lots are kept in sync
  // with the row: quantities for the rows already here, plus any lot the draft
  // has not seen yet. Unsaved "Tambah lot" rows stay where they are.
  const syncStocks = form.syncStocks;
  useEffect(() => {
    syncStocks(product.stocks);
  }, [product.stocks, syncStocks]);

  // Ctrl+Z / Ctrl+Shift+Z (and Ctrl+Y) drive the form history. A dialog owns its
  // own inputs, and a save in flight is not undoable, so stand down for both.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.altKey || busy || confirmOpen || adjustLot !== null) return;
      const key = event.key.toLowerCase();
      const wantsUndo = key === "z" && !event.shiftKey;
      const wantsRedo = (key === "z" && event.shiftKey) || key === "y";
      if (!wantsUndo && !wantsRedo) return;
      event.preventDefault();
      if (wantsUndo) undo();
      else redo();
    }
    document.body.addEventListener("keydown", handleKeyDown);
    return () => document.body.removeEventListener("keydown", handleKeyDown);
  }, [busy, confirmOpen, adjustLot, undo, redo]);

  function buildOps(): Op[] {
    const { draft } = form;
    const ops: Op[] = [];
    const name = draft.name.trim();

    if (name !== product.name || draft.note !== product.note) {
      ops.push(service.product.set.info(product.id, { name, note: draft.note }));
    }

    const originalListingIds = new Set(product.listings.map((listing) => listing.id));
    const draftListingKeys = new Set(draft.listings.map((listing) => listing.key));
    // A single listing's name *is* the product name (`setName` writes both), so a
    // renamed product turns up here as a listing update as well — that is exactly
    // the rename the single-listing mode promises.
    for (const listing of draft.listings) {
      const input = toListingInput(listing);
      if (originalListingIds.has(listing.key)) {
        const original = product.listings.find((item) => item.id === listing.key);
        if (original !== undefined && listingChanged(original, input)) {
          ops.push(service.product.set.listing.update(product.id, listing.key, input));
        }
      } else {
        ops.push(service.product.set.listing.add(product.id, input));
      }
    }
    for (const listing of product.listings) {
      if (!draftListingKeys.has(listing.id)) {
        ops.push(service.product.set.listing.remove(product.id, listing.id));
      }
    }

    const originalPropertyIds = new Set(product.properties.map((property) => property.id));
    const draftPropertyKeys = new Set(draft.properties.map((property) => property.key));
    for (const property of draft.properties) {
      const input = { key: property.name.trim(), value: property.value };
      if (originalPropertyIds.has(property.key)) {
        const original = product.properties.find((item) => item.id === property.key);
        if (
          original !== undefined &&
          (original.key !== input.key || original.value !== input.value)
        ) {
          ops.push(service.product.set.property.update(product.id, property.key, input));
        }
      } else {
        ops.push(service.product.set.property.add(product.id, input));
      }
    }
    for (const property of product.properties) {
      if (!draftPropertyKeys.has(property.id)) {
        ops.push(service.product.set.property.remove(product.id, property.id));
      }
    }

    const originalProductNameIds = new Set(product.productNames.map((name) => name.id));
    const draftProductNameKeys = new Set(draft.productNames.map((name) => name.key));
    for (const productName of draft.productNames) {
      const input = { value: productName.value.trim() };
      if (originalProductNameIds.has(productName.key)) {
        const original = product.productNames.find((item) => item.id === productName.key);
        if (original !== undefined && original.value !== input.value) {
          ops.push(service.product.set.productName.update(product.id, productName.key, input));
        }
      } else {
        ops.push(service.product.set.productName.add(product.id, input));
      }
    }
    for (const productName of product.productNames) {
      if (!draftProductNameKeys.has(productName.id)) {
        ops.push(service.product.set.productName.remove(product.id, productName.id));
      }
    }

    const originalStockIds = new Set(product.stocks.map((stock) => stock.id));
    const draftStockKeys = new Set(draft.stocks.map((stock) => stock.key));
    for (const stock of draft.stocks) {
      const capital = parseNumber(stock.capital);
      if (originalStockIds.has(stock.key)) {
        const original = product.stocks.find((item) => item.id === stock.key);
        // Quantity is edited through the adjust dialog (saved immediately), so
        // Simpan only carries capital changes and must not clobber the lot's
        // current value with a stale draft value.
        if (original !== undefined && original.capital !== capital) {
          ops.push(
            service.product.stock.adjust(product.id, stock.key, {
              value: original.value,
              capital,
            }),
          );
        }
      } else {
        const value = Math.max(0, Math.round(parseNumber(stock.value)));
        ops.push(service.product.stock.receive(product.id, { value, capital }));
      }
    }
    // A persisted lot missing from the draft is a soft delete, committed with
    // Simpan like every other form removal — not when the trash button is clicked.
    for (const stock of product.stocks) {
      if (!draftStockKeys.has(stock.id)) {
        ops.push(service.product.stock.remove(product.id, stock.id));
      }
    }

    // Categories are a set of ids plus the names that have no id yet, and the two
    // are resolved by different things: the ids can be written now, a name has to
    // be created first. So the whole thing is one op — the creates return the ids
    // the link write needs, and `Effect.all`'s order is preserved inside it.
    //
    // Nothing here has been written before `Simpan`: a name typed in the picker is
    // only a draft entry until this runs, and a create that succeeds followed by a
    // link that fails leaves a category no product is filed under (harmless, and
    // visible on the Category page) — the product row itself is untouched.
    const originalCategories = new Set(product.categoryIds);
    const draftCategories = new Set(draft.categories);
    const categoriesChanged =
      originalCategories.size !== draftCategories.size ||
      [...draftCategories].some((id) => !originalCategories.has(id));
    if (categoriesChanged || draft.newCategories.length > 0) {
      ops.push(
        Effect.gen(function* () {
          const created: string[] = [];
          for (const name of draft.newCategories) {
            created.push(yield* service.category.add({ name }));
          }
          yield* service.product.set.categories(product.id, [...draft.categories, ...created]);
        }),
      );
    }

    return ops;
  }

  async function handleSave() {
    if (!form.validate()) return;
    const ops = buildOps();
    if (ops.length === 0) {
      // A lot adjusted through the dialog is already committed — nothing is left
      // for `Simpan` to send, but the change the user just made *is* saved, and
      // "tidak ada perubahan" would read as a failure of it.
      if (adjusted) {
        setAdjusted(false);
        toast.success("Perubahan disimpan.");
        return;
      }
      // Enter on an untouched form asks "saved?" and deserves an answer, or the
      // key reads as broken. Nothing was written, so say exactly that.
      toast("Tidak ada perubahan untuk disimpan.");
      return;
    }

    setPending(true);
    setError(null);
    const result = await Effect.runPromise(Effect.all(ops, { concurrency: 1 }).pipe(Effect.either));

    if (result._tag === "Left") {
      setError(failureMessage(result.left));
      setPending(false);
      return;
    }

    const fresh = await Effect.runPromise(service.product.get.byId(product.id).pipe(Effect.either));
    if (fresh._tag === "Right") form.reset(draftFromProduct(fresh.right));
    setPending(false);
    setAdjusted(false);
    toast.success("Perubahan disimpan.");
  }

  /**
   * The whole pane is a `<form>`, so Enter in any field is `Simpan` — the fast
   * path a cashier expects after fixing one price. Enter inside a dialog does
   * not reach here: Radix portals them out of the form.
   */
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await handleSave();
  }

  /**
   * Replays the whole product journal into the local `stocks` cache. The write
   * is immediate, like a stock adjustment, so it is not part of the draft form;
   * any corrected lot (value and capital) is pushed straight into the draft and
   * its history snapshots so undo cannot resurrect the drifted cache.
   */
  async function handleRecalculate() {
    setRecalculating(true);
    setError(null);
    const result = await Effect.runPromise(
      service.product.stock.recalculate(product.id).pipe(Effect.either),
    );
    if (result._tag === "Left") {
      setRecalculating(false);
      setError(result.left.message);
      return;
    }
    if (result.right.changed > 0) {
      form.syncStocks(result.right.stocks, {
        syncCapital: true,
        updateHistory: true,
        reconcile: true,
      });
      setAdjusted(true);
      toast.success(`Stok dihitung ulang: ${result.right.changed} lot diperbarui.`);
    } else {
      toast("Stok sudah sesuai dengan riwayat.");
    }
    setRecalculating(false);
  }

  /** Returns an error message, or `null` on success (the dialog closes itself). */
  async function performDelete(): Promise<string | null> {
    setDeleting(true);
    const result = await Effect.runPromise(service.product.delete(product.id).pipe(Effect.either));
    setDeleting(false);
    if (result._tag === "Right") {
      back();
      return null;
    }
    return result.left.message;
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col border bg-card">
      {/* One card, one sheet: the sections are blocks of it, separated by a
          thick rule, instead of a card each inside the card. */}
      <FlatSectionSurface>
        <div className="flex flex-col divide-y-2 divide-border">
          <div className="px-4 py-4">
            <InfoFields form={form} disabled={busy} />
          </div>
          <ListingsFields form={form} disabled={busy} />
          <StocksFields
            form={form}
            disabled={busy}
            lockedKeys={lockedStockKeys}
            onRemoveStock={(stock) => form.removeStock(stock.key)}
            onRecalculate={() => void handleRecalculate()}
            recalculating={recalculating}
            onAdjustValue={(stock) => {
              const lot = product.stocks.find((item) => item.id === stock.key);
              if (lot !== undefined) setAdjustLot(lot);
            }}
          />
          <CategoriesFields form={form} disabled={busy} />
          <ProductNamesFields form={form} disabled={busy} />
          <PropertiesFields form={form} disabled={busy} />
        </div>
      </FlatSectionSurface>
      <TextError className="px-4 pb-2">{error}</TextError>
      <SaveBar
        disabled={busy}
        saving={pending}
        canUndo={canUndo}
        canRedo={canRedo}
        onDelete={can("product.delete") ? () => setConfirmOpen(true) : undefined}
        onUndo={undo}
        onRedo={redo}
      />
      <ConfirmDelete
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Hapus produk?"
        description={`"${product.name}" akan dihapus dan tidak muncul lagi di daftar produk. Gambarnya ikut dihapus dari perangkat ini.`}
        onConfirm={performDelete}
      />
      {adjustLot !== null ? (
        <StockAdjust
          product={product}
          lot={adjustLot}
          onClose={() => setAdjustLot(null)}
          onSaved={() => setAdjusted(true)}
        />
      ) : null}
    </form>
  );
}

/** One half of the undo/redo pair. Icon-only, so the label and shortcut live in
 *  `aria-label`/`title` rather than the markup. */
function HistoryButton({
  label,
  hint,
  disabled,
  onClick,
  icon,
}: {
  label: string;
  hint: string;
  disabled: boolean;
  onClick?: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={`${label} (${hint})`}
      onClick={onClick}
      className="flex items-center px-3 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
    >
      {icon}
    </button>
  );
}

/**
 * The sticky footer of the form. It is chrome — `Hapus`, undo/redo and `Simpan`
 * are the same buttons whether or not a product has been read — so it is drawn
 * once here and once, disabled, by the pending shape below.
 *
 * `Simpan` is the form's submit button, so Enter in any field and a click on it
 * are the same action.
 */
function SaveBar({
  disabled,
  saving = false,
  canUndo = false,
  canRedo = false,
  onDelete,
  onUndo,
  onRedo,
}: {
  disabled: boolean;
  saving?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onDelete?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 flex items-center justify-between gap-2 border-t bg-card/95 px-4 py-3 backdrop-blur">
      {onDelete === undefined ? (
        <span />
      ) : (
        <Button type="button" variant="destructive" onClick={onDelete} disabled={disabled}>
          Hapus
        </Button>
      )}
      <div className="flex items-stretch gap-2">
        <div className="flex items-stretch overflow-hidden rounded-md border border-input bg-background shadow-sm">
          <HistoryButton
            label="Urungkan"
            hint="Ctrl+Z"
            disabled={disabled || !canUndo}
            onClick={onUndo}
            icon={<Undo2 className="size-5" />}
          />
          <span className="w-px self-stretch bg-border" aria-hidden />
          <HistoryButton
            label="Ulangi"
            hint="Ctrl+Shift+Z"
            disabled={disabled || !canRedo}
            onClick={onRedo}
            icon={<Redo2 className="size-5" />}
          />
        </div>
        <Button type="submit" disabled={disabled}>
          Simpan
          <Spinner when={saving} />
        </Button>
      </div>
    </div>
  );
}

/**
 * The form before its product — the whole form, minus the values.
 *
 * Every word on this screen is static, so every word is drawn at once: the five
 * section titles and their descriptions, each field's label and hint, the row
 * titles ("Listing 1", or the single-listing line that stands in for it), the
 * `Tambah` buttons, and the
 * `Hapus` / `Urungkan` / `Ulangi` / `Simpan` bar. What is missing is the *values*,
 * and a value's placeholder is the real control — an input is input-tall, the note
 * is three lines tall, the combobox keeps its chevron — painted as a skeleton.
 * Nothing here is a guessed height, and nothing moves when the values land.
 *
 * The card, its dividers and the flat sections come from the same
 * `FlatSectionSurface` the real pane uses, so the sheet itself never redraws.
 *
 * Nor are the words copied: they come from the same constants the form reads
 * (`INFO_LABELS`, `LISTING_ROW`, `STOCK_ROW`, `PROPERTY_ROW`, `NAMES_ROW`), and
 * every row's placeholder is exported beside the row it stands in for, so the two
 * states cannot drift apart.
 *
 * The row *count* of a section is data, so it is not invented: one row holds each
 * body — the minimum a product always has — and the rest grow downwards. One
 * listing is also the shape a product usually has, so the listing section is
 * drawn in its single-listing form: a second listing is what `Tambah` creates, and
 * that is the only thing that makes the section taller.
 */
export function EditPaneSkeleton() {
  return (
    <div className="flex flex-col border bg-card" aria-busy="true" aria-label="Memuat produk">
      <FlatSectionSurface>
        <div className="flex flex-col divide-y-2 divide-border">
          <div className="flex flex-col gap-3 px-4 py-4">
            <Field label={INFO_LABELS.name}>
              <PendingInput placeholder={INFO_PLACEHOLDERS.name} />
            </Field>
            <Field label={INFO_LABELS.note}>
              <PendingTextarea rows={3} placeholder={INFO_PLACEHOLDERS.note} />
            </Field>
          </div>

          <Section {...listingsSection(true)} action={<SectionAdd disabled />}>
            <ListingRowSkeleton />
          </Section>

          <Section {...STOCKS_SECTION} action={<SectionAdd label="Tambah lot" disabled />}>
            <StockRowSkeleton index={0} />
          </Section>

          {/* Below the money, where the real pane files them. */}
          <Section {...NAMES_SECTION} action={<SectionAdd disabled />}>
            <NameRowSkeleton />
          </Section>

          <Section {...PROPERTIES_SECTION} action={<SectionAdd disabled />}>
            <PropertyRowSkeleton />
          </Section>
        </div>
      </FlatSectionSurface>

      <SaveBar disabled />
    </div>
  );
}
