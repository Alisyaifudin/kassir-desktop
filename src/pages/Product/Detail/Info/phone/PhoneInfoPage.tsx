import { useEffect, useMemo, useState } from "react";
import { Effect } from "effect";
import { Redo2, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { NumberField } from "~/components/NumberField";
import { Skeleton } from "~/components/ui/skeleton";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { useBack, useLocation } from "~/services/route/react";
import { service } from "~/services";
import type { CategoryDuplicateName, CategoryError } from "~/services/category";
import type {
  Listing,
  ListingInput,
  ProductDuplicateCode,
  ProductError,
  ProductFull,
  Stock,
} from "~/services/product";
import { NotFound } from "~/components/NotFound";
import { useCan } from "~/hooks/use-user";
import { cn } from "~/lib/utils";
import { categoryMessage } from "~/pages/Category/util-category";
import { draftFromProduct, parseNumber, toListingInput } from "../../../Form/types";
import { useProductForm } from "../../../Form/useProductForm";
import { PhoneProductFields } from "../../../phone/PhoneFormFields";
import { PhoneField } from "../../../phone/ui";
import { pageData } from "../../data";
import { useId } from "../../use-id";
import { UserInfo } from "../z-UserInfo";

type Op = Effect.Effect<
  unknown,
  ProductError | ProductDuplicateCode | CategoryError | CategoryDuplicateName
>;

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

export function PhoneInfoPage() {
  const id = useId();
  return (
    <pageData.Gate
      keys={["products"]}
      delay={0}
      pulse={<PhoneInfoLoading />}
      error={(error) => (
        <PhoneErrorState
          title="Detail produk gagal dimuat"
          description="Data produk belum bisa dibaca. Coba lagi sebentar."
          detail={error.message}
        />
      )}
    >
      {({ products }) => {
        const product = products.find((item) => item.id === id);
        if (product === undefined) return <NotFound />;
        return <InfoBody product={product} />;
      }}
    </pageData.Gate>
  );
}

function InfoBody({ product }: { product: ProductFull }) {
  const can = useCan();
  if (!can("product.edit")) return <ReadOnlyInfo product={product} />;
  return <PhoneEditPane product={product} />;
}

function ReadOnlyInfo({ product }: { product: ProductFull }) {
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `product:${product.id}:info`));
  return (
    <div ref={scrollRef} className="h-full overflow-y-auto px-4 py-3">
      <UserInfo product={product} />
    </div>
  );
}

function PhoneInfoLoading() {
  return (
    <div
      className="flex flex-col divide-y-2 divide-foreground"
      aria-busy="true"
      aria-label="Memuat produk"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-3 px-3 py-3">
          <Skeleton className="h-5 w-28 rounded-none" />
          <Skeleton className="h-11 w-full rounded-none" />
          <Skeleton className="h-11 w-full rounded-none" />
        </div>
      ))}
    </div>
  );
}

function PhoneEditPane({ product }: { product: ProductFull }) {
  const form = useProductForm(draftFromProduct(product));
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `product:${product.id}:info`));
  const back = useBack("/products");
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [adjustLot, setAdjustLot] = useState<Stock | null>(null);
  const [adjusted, setAdjusted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { undo, redo, canUndo, canRedo } = form;
  const can = useCan();
  const busy = pending || deleting || recalculating;

  const lockedStockKeys = useMemo(
    () => new Set(product.stocks.map((stock) => stock.id)),
    [product.stocks],
  );

  const syncStocks = form.syncStocks;
  useEffect(() => {
    syncStocks(product.stocks);
  }, [product.stocks, syncStocks]);

  function buildOps(): Op[] {
    const { draft } = form;
    const ops: Op[] = [];
    const name = draft.name.trim();

    if (name !== product.name || draft.note !== product.note) {
      ops.push(service.product.set.info(product.id, { name, note: draft.note }));
    }

    const originalListingIds = new Set(product.listings.map((listing) => listing.id));
    const draftListingKeys = new Set(draft.listings.map((listing) => listing.key));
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
        if (original !== undefined && (original.key !== input.key || original.value !== input.value)) {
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
    for (const stock of product.stocks) {
      if (!draftStockKeys.has(stock.id)) {
        ops.push(service.product.stock.remove(product.id, stock.id));
      }
    }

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
          yield* service.product.set.categories(product.id, [
            ...draft.categories,
            ...created,
          ]);
        }),
      );
    }

    return ops;
  }

  async function handleSave() {
    if (!form.validate()) return;
    const ops = buildOps();
    if (ops.length === 0) {
      if (adjusted) {
        setAdjusted(false);
        toast.success("Perubahan disimpan.");
        return;
      }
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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await handleSave();
  }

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
    <form onSubmit={handleSubmit} className="flex h-full min-h-0 flex-col overflow-hidden">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col pb-2">
          <PhoneProductFields
            form={form}
            disabled={busy}
            lockedStockKeys={lockedStockKeys}
            onRemoveStock={(stock) => form.removeStock(stock.key)}
            onAdjustValue={(stock) => {
              const lot = product.stocks.find((item) => item.id === stock.key);
              if (lot !== undefined) setAdjustLot(lot);
            }}
            onRecalculate={() => void handleRecalculate()}
            recalculating={recalculating}
          />
          {error === null ? null : <TextError className="px-3 py-2">{error}</TextError>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-border bg-background px-4 py-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-none border border-border shadow-none"
          aria-label="Urungkan"
          disabled={busy || !canUndo}
          onClick={undo}
        >
          <Undo2 className="size-5" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-none border border-border shadow-none"
          aria-label="Ulangi"
          disabled={busy || !canRedo}
          onClick={redo}
        >
          <Redo2 className="size-5" />
        </Button>
        {can("product.delete") ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 gap-1 rounded-none border border-destructive px-3 text-sm text-destructive shadow-none hover:bg-destructive/10 hover:text-destructive"
            aria-label="Hapus produk"
            title="Hapus produk"
            disabled={busy}
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2 className="size-4" />
            Hapus
          </Button>
        ) : null}
        <Button
          type="submit"
          className="min-h-11 min-w-0 flex-1 rounded-none border border-foreground bg-foreground text-background shadow-none hover:bg-foreground/90"
          disabled={busy}
        >
          Simpan
          <Spinner when={pending} />
        </Button>
      </div>

      <PhoneSheet
        open={confirmOpen}
        onOpenChange={(open) => {
          if (deleting) return;
          if (!open) setDeleteError(null);
          setConfirmOpen(open);
        }}
        title="Hapus produk?"
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-none border border-border shadow-none"
              disabled={deleting}
              onClick={() => {
                setDeleteError(null);
                setConfirmOpen(false);
              }}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1 rounded-none border border-border shadow-none"
              disabled={deleting}
              onClick={() => {
                setDeleteError(null);
                void performDelete().then((message) => {
                  if (message === null) setConfirmOpen(false);
                  else setDeleteError(message);
                });
              }}
            >
              Hapus
              <Spinner when={deleting} />
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">&ldquo;{product.name}&rdquo;</span> akan
          dihapus dan tidak muncul lagi di daftar produk. Gambarnya ikut dihapus dari perangkat
          ini.
        </p>
        <TextError>{deleteError}</TextError>
      </PhoneSheet>

      {adjustLot === null ? null : (
        <PhoneStockAdjust
          product={product}
          lot={adjustLot}
          onClose={() => setAdjustLot(null)}
          onSaved={() => setAdjusted(true)}
        />
      )}
    </form>
  );
}

function PhoneStockAdjust({
  product,
  lot,
  onClose,
  onSaved,
}: {
  product: ProductFull;
  lot: Stock;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = product.stocks.find((stock) => stock.id === lot.id) ?? lot;
  const hasAmount = amount.trim() !== "" && amount !== "-";
  const delta = hasAmount ? Math.round(parseNumber(amount)) : 0;
  const next = current.value + delta;
  const problem = !hasAmount
    ? null
    : delta === 0
      ? "Jumlah tidak boleh 0."
      : next < 0
        ? "Stok lot tidak mencukupi."
        : null;
  const canSave = hasAmount && delta !== 0 && next >= 0 && !busy;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError(null);
    const result = await Effect.runPromise(
      service.product.stock
        .adjust(product.id, current.id, {
          value: next,
          capital: current.capital,
          note: note.trim(),
        })
        .pipe(Effect.either),
    );
    setBusy(false);
    if (result._tag === "Left") {
      setError(result.left.message);
      return;
    }
    onSaved();
    onClose();
  }

  return (
    <PhoneSheet
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Sesuaikan stok"
      description={`Stok sekarang ${current.value.toLocaleString("id-ID")} pcs · modal ${current.capital.toLocaleString("id-ID")} / pcs.`}
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-none border border-border shadow-none"
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="phone-stock-adjust-form"
            className="min-h-11 flex-1 rounded-none border border-foreground bg-foreground text-background shadow-none hover:bg-foreground/90"
            disabled={!canSave}
          >
            Simpan
            <Spinner when={busy} />
          </Button>
        </div>
      }
    >
      <form id="phone-stock-adjust-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <PhoneField label="Perubahan (pcs)" hint="cth. 12 untuk menambah, -5 untuk mengurangi">
          <NumberField
            value={amount}
            disabled={busy}
            onValueChange={setAmount}
            placeholder="0"
            className="h-11 w-full min-w-0 rounded-none border border-border shadow-none"
          />
        </PhoneField>
        <PhoneField label="Catatan">
          <Input
            value={note}
            disabled={busy}
            onChange={(event) => setNote(event.currentTarget.value)}
            placeholder="cth. rusak"
            className="h-11 w-full min-w-0 rounded-none border border-border shadow-none"
          />
        </PhoneField>
        <p className={cn("text-sm", problem ? "text-destructive" : "text-muted-foreground")}>
          {problem ??
            (hasAmount
              ? `Stok baru: ${current.value.toLocaleString("id-ID")} → ${next.toLocaleString("id-ID")} pcs`
              : `Stok saat ini: ${current.value.toLocaleString("id-ID")} pcs`)}
        </p>
        <TextError>{error}</TextError>
      </form>
    </PhoneSheet>
  );
}
