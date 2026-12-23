import { useState } from "react";
import { Either } from "effect";
import { Plus, Tags, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { useMutation } from "~/components/Loader";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { service } from "~/services";
import type { Category } from "~/services/category";
import { pageData } from "../data";
import { categoryMessage } from "../util-category";
import { useNew } from "../use-new";
import { useRename } from "../use-rename";
import { PhoneField } from "../../Product/phone/ui";

export function PhoneCategoriesPage() {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <pageData.Provider sources={{ categories: service.category.get.changes }}>
      <main className="flex h-full min-h-0 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <pageData.Gate
            keys={["categories"]}
            pulse={<Loading />}
            error={(error) => (
              <PhoneErrorState
                title="Kategori gagal dimuat"
                description="Daftar kategori belum bisa dibaca. Coba lagi sebentar."
                detail={error.message}
              />
            )}
          >
            {({ categories }) => (
              <CategoryList categories={categories} onAdd={() => setAddOpen(true)} />
            )}
          </pageData.Gate>
        </div>
        <div className="shrink-0 border-t bg-background px-4 py-3">
          <Button className="h-11 w-full" onClick={() => setAddOpen(true)}>
            <Plus className="size-5" />
            Tambah Kategori
          </Button>
        </div>
        <AddCategorySheet open={addOpen} onOpenChange={setAddOpen} />
      </main>
    </pageData.Provider>
  );
}

function CategoryList({
  categories,
  onAdd,
}: {
  categories: Category[];
  onAdd: () => void;
}) {
  if (categories.length === 0) {
    return (
      <PhoneEmptyState
        icon={<Tags className="size-6" />}
        title="Belum ada kategori"
        description="Tambahkan kategori untuk mulai mengelompokkan produk."
        action={
          <Button variant="outline" className="mt-2 min-h-11" onClick={onAdd}>
            Tambah Kategori
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          Kelompok produk agar katalog mudah dijelajahi.
        </p>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary tabular-nums">
          {categories.length} kategori
        </span>
      </div>
      <ul className="flex flex-col gap-2.5" aria-label="Daftar kategori">
        {categories.map((category) => (
          <CategoryCard key={category.id} category={category} />
        ))}
      </ul>
    </div>
  );
}

function CategoryCard({ category }: { category: Category }) {
  const { handleSubmit, error, loading, name } = useRename(category.id, category.name);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { error: deleteError, pending, mutate } = useMutation(service.category.delete.byId);

  async function confirmDelete() {
    const result = await mutate(category.id);
    if (Either.isRight(result)) setDeleteOpen(false);
  }

  return (
    <li className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <PhoneField label="Nama kategori" className="min-w-0 flex-1">
          <Input
            name="name"
            value={name.value}
            onChange={(event) => name.set(event.currentTarget.value)}
            aria-label={`Nama kategori ${category.name}`}
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
        <Spinner when={loading} />
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0 gap-1.5 border-destructive/30 px-3 text-sm text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label={`Hapus ${category.name}`}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2 className="size-4" />
          Hapus
        </Button>
      </form>
      <TextError>{error}</TextError>

      <PhoneSheet
        open={deleteOpen}
        onOpenChange={(open) => {
          if (pending) return;
          setDeleteOpen(open);
        }}
        title="Hapus kategori?"
        description={`Hapus kategori: ${category.name}?`}
        footer={
          <div className="flex gap-2">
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
        }
      >
        <div className="flex flex-col gap-2">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Kategori <span className="font-medium text-foreground">{category.name}</span> akan
            dihapus. Produk di dalamnya tidak dihapus.
          </p>
          <TextError>{categoryMessage(deleteError)}</TextError>
        </div>
      </PhoneSheet>
    </li>
  );
}

function AddCategorySheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { handleSubmit, error, loading, name } = useNew(() => onOpenChange(false));
  const empty = name.value.trim() === "";

  return (
    <PhoneSheet
      open={open}
      onOpenChange={(next) => {
        if (loading) return;
        onOpenChange(next);
      }}
      title="Tambah Kategori"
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
            form="phone-category-add"
            className="min-h-11 flex-1"
            disabled={loading || empty}
          >
            Tambah
            <Spinner when={loading} />
          </Button>
        </div>
      }
    >
      <form id="phone-category-add" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <PhoneField
          label="Nama"
          htmlFor="phone-category-name"
          hint="Kelompok produk, misalnya Minuman, Makanan, atau Sabun."
          error={error ?? undefined}
        >
          <Input
            id="phone-category-name"
            name="name"
            placeholder="mis. Minuman"
            value={name.value}
            onChange={(event) => name.set(event.currentTarget.value)}
            className="h-11 w-full min-w-0"
          />
        </PhoneField>
      </form>
    </PhoneSheet>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat kategori">
      <Skeleton className="h-5 w-full rounded" />
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex items-end gap-2 rounded-2xl border bg-card p-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-11 w-full rounded-md" />
          </div>
          <Skeleton className="h-11 w-24 rounded-md" />
        </div>
      ))}
    </div>
  );
}
