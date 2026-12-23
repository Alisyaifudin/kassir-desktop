import { useMemo } from "react";
import { X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Combobox, type ComboboxOption } from "~/components/ui/combobox";
import { Skeleton } from "~/components/ui/skeleton";
import { TextError } from "~/components/TextError";
import { getProductKind } from "~/lib/constants";
import type { Category } from "~/services/category";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { pageData } from "../data";
import { availableKinds } from "../use-filtered";
import type {
  ListState,
  ListStatePatch,
  MarginFilter,
  PublishFilter,
  StockFilter,
} from "../use-list-state";
import { PhoneSegmented } from "./ui";

const STATUS_OPTIONS: { value: PublishFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "published", label: "Terbit" },
  { value: "unpublished", label: "Belum terbit" },
];

const STOCK_OPTIONS: { value: StockFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "in", label: "Ada" },
  { value: "low", label: "Menipis" },
  { value: "out", label: "Habis" },
];

const MARGIN_OPTIONS: { value: MarginFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "profit", label: "Untung" },
  { value: "loss", label: "Rugi" },
];

export function PhoneFilterSheet({
  open,
  onOpenChange,
  state,
  set,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: ListState;
  set: (patch: ListStatePatch) => void;
}) {
  const activeCount =
    state.kinds.length +
    state.categories.length +
    (state.stock !== "all" ? 1 : 0) +
    (state.margin !== "all" ? 1 : 0) +
    (state.publish !== "all" ? 1 : 0);

  function toggleKind(kind: string) {
    set({
      kinds: state.kinds.includes(kind)
        ? state.kinds.filter((current) => current !== kind)
        : [...state.kinds, kind],
    });
  }

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="flex items-center gap-2">
          Filter
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {activeCount} aktif
          </span>
        </span>
      }
      description="Saring katalog per jenis, kategori, status, stok, dan margin."
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            disabled={activeCount === 0}
            onClick={() =>
              set({ kinds: [], categories: [], stock: "all", margin: "all", publish: "all" })
            }
          >
            Reset
          </Button>
          <Button type="button" className="min-h-11 flex-[2]" onClick={() => onOpenChange(false)}>
            Selesai
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Saring katalog per jenis, kategori, status, stok, dan margin. Setiap pilihan langsung
          berlaku.
        </p>

        <pageData.Gate keys={["products"]} delay={0} pulse={null} error={null}>
          {({ products }) => {
            const kinds = availableKinds(products);
            if (kinds.length === 0) return null;
            return (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Jenis</span>
                <div className="grid grid-cols-2 gap-2">
                  {kinds.map((kind) => {
                    const selected = state.kinds.includes(kind);
                    return (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleKind(kind)}
                        className="flex min-h-11 items-center gap-2 rounded-xl border bg-background px-3 text-left text-sm font-medium transition-colors hover:bg-accent"
                      >
                        <span
                          aria-hidden="true"
                          className={
                            selected
                              ? "flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-primary"
                              : "size-5 shrink-0 rounded-full border-2 border-muted-foreground/40"
                          }
                        >
                          {selected ? <span className="size-2 rounded-full bg-primary-foreground" /> : null}
                        </span>
                        <span className="min-w-0 truncate">{getProductKind(kind)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }}
        </pageData.Gate>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Kategori</span>
          <pageData.Gate
            keys={["categories"]}
            delay={0}
            pulse={<Skeleton className="h-11 w-full rounded-xl" />}
            error={() => <TextError>Kategori gagal dimuat.</TextError>}
          >
            {({ categories }) => <CategoryPicks categories={categories} state={state} set={set} />}
          </pageData.Gate>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Status</span>
          <PhoneSegmented
            value={state.publish}
            options={STATUS_OPTIONS}
            onChange={(publish) => set({ publish })}
            ariaLabel="Status terbit"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Stok</span>
          <PhoneSegmented
            value={state.stock}
            options={STOCK_OPTIONS}
            onChange={(stock) => set({ stock })}
            ariaLabel="Status stok"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Margin</span>
          <PhoneSegmented
            value={state.margin}
            options={MARGIN_OPTIONS}
            onChange={(margin) => set({ margin })}
            ariaLabel="Status margin"
          />
        </div>
      </div>
    </PhoneSheet>
  );
}

function CategoryPicks({
  categories,
  state,
  set,
}: {
  categories: Category[];
  state: ListState;
  set: (patch: ListStatePatch) => void;
}) {
  const picked = state.categories;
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

  function toggle(id: string) {
    set({
      categories: picked.includes(id)
        ? picked.filter((current) => current !== id)
        : [...picked, id],
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Combobox
        value=""
        onValueChange={toggle}
        options={options}
        adder
        placeholder="Pilih kategori..."
        aria-label="Pilih kategori"
        emptyText="Tidak ada kategori lain"
        className="min-h-11"
      />
      {picked.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2" aria-label="Kategori terpilih">
          {picked.map((id) => {
            const category = byId.get(id);
            if (category === undefined) return null;
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-label={`Lepas kategori ${category.name}`}
                  onClick={() => toggle(id)}
                  className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full bg-primary/10 px-3 text-sm font-medium text-primary"
                >
                  <span className="truncate">{category.name}</span>
                  <X className="size-4 shrink-0" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
