import { useEffect, useRef, useState } from "react";
import { Either } from "effect";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Info,
  Plus,
  Tags,
  Trash2,
} from "lucide-react";
import { useMutation } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import type { ReportCategory } from "~/services/report";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneEmptyState, PhoneErrorState } from "~/phone/ui/PhoneStates";
import { pageData, sources } from "./data";

/** Phone Kategori Laporan: stacked rename/reorder cards and add/delete sheets. */
export default function PhoneCategoriesPage() {
  const [open, setOpen] = useState(false);

  return (
    <pageData.Provider sources={sources}>
      <main className="flex h-full min-h-0 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 pb-4">
          <p className="text-sm text-muted-foreground">
            Arti tiap baris di laporan keuangan. Urutannya menentukan urutan di PDF.
          </p>
          <List />
          <div className="flex items-start gap-2 rounded-xl bg-primary/5 p-3 text-xs text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <p>Gunakan tombol panah untuk mengubah urutan baris. Urutan ini juga dipakai di PDF.</p>
          </div>
          <p className="text-center text-[11px] text-muted-foreground">
            Perubahan tersimpan otomatis
          </p>
        </div>

        <div className="shrink-0 border-t bg-background px-4 pt-3 pb-3">
          <Button type="button" className="min-h-12 w-full" onClick={() => setOpen(true)}>
            <Plus aria-hidden="true" className="size-5" />
            Tambah kategori
          </Button>
        </div>
      </main>
      <AddCategorySheet open={open} onOpenChange={setOpen} />
    </pageData.Provider>
  );
}

function List() {
  return (
    <pageData.Gate
      keys={["categories"]}
      pulse={<LoadingList />}
      error={(error) => <CategoriesError error={error} />}
    >
      {({ categories }) => <Rows categories={categories} />}
    </pageData.Gate>
  );
}

function CategoriesError({ error }: { error: { message: string } }) {
  const refresh = pageData.useRefresh();
  return (
    <PhoneErrorState
      title="Kategori bermasalah"
      description="Daftar kategori belum bisa dibaca. Coba lagi setelah masalahnya hilang."
      detail={error.message}
      onRetry={() => refresh("categories")}
      className="mx-0 my-0"
    />
  );
}

function Rows({ categories }: { categories: ReportCategory[] }) {
  const reorder = useMutation(service.report.set.categoryOrder);

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const ids = categories.map((category) => category.id);
    const moved = ids[index];
    const replaced = ids[target];
    if (moved === undefined || replaced === undefined) return;
    ids[index] = replaced;
    ids[target] = moved;
    void reorder.mutate(ids);
  }

  if (categories.length === 0) {
    return (
      <div className="rounded-2xl border bg-card">
        <PhoneEmptyState
          icon={<Tags aria-hidden="true" className="size-6" />}
          title="Belum ada kategori"
          description="Tambahkan satu untuk mulai mengartikan baris laporan."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-medium text-muted-foreground">Kategori laporan</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {categories.length} baris
        </span>
      </div>
      <div className="divide-y overflow-hidden rounded-2xl border bg-card">
        {categories.map((category, index) => (
          <CategoryCard
            key={category.id}
            category={category}
            first={index === 0}
            last={index === categories.length - 1}
            onMoveUp={() => move(index, -1)}
            onMoveDown={() => move(index, 1)}
            busy={reorder.pending}
          />
        ))}
      </div>
      <TextError>{reorder.error?.message}</TextError>
    </div>
  );
}

function CategoryCard({
  category,
  first,
  last,
  onMoveUp,
  onMoveDown,
  busy,
}: {
  category: ReportCategory;
  first: boolean;
  last: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  busy: boolean;
}) {
  const [name, setName] = useState(category.name);
  const committing = useRef(false);
  const rename = useMutation((next: string) => service.report.set.category(category.id, next));
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    setName(category.name);
  }, [category.name]);

  async function commit() {
    if (committing.current) return;
    const next = name.trim();
    if (next === "" || next === category.name) {
      setName(category.name);
      return;
    }
    committing.current = true;
    try {
      const result = await rename.mutate(next);
      if (Either.isLeft(result)) setName(category.name);
    } finally {
      committing.current = false;
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void commit();
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-start gap-2">
        <GripVertical
          aria-hidden="true"
          className="mt-3 size-4 shrink-0 text-muted-foreground"
        />
        <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-2">
          <Input
            aria-label={`Nama kategori ${category.name}`}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            onBlur={() => void commit()}
            className="min-h-11 w-full rounded-xl text-base"
          />
          <Spinner when={rename.pending} />
        </form>
      </div>

      <div className="flex items-center justify-between gap-2 pl-6">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-medium",
            category.builtin
              ? "bg-muted text-muted-foreground"
              : "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
          )}
        >
          {category.builtin ? "Bawaan" : "Sendiri"}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Naikkan ${category.name}`}
            disabled={first || busy}
            onClick={onMoveUp}
            className="size-11 shrink-0 rounded-xl"
          >
            <ArrowUp aria-hidden="true" className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={`Turunkan ${category.name}`}
            disabled={last || busy}
            onClick={onMoveDown}
            className="size-11 shrink-0 rounded-xl"
          >
            <ArrowDown aria-hidden="true" className="size-4" />
          </Button>
          {category.builtin ? null : (
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={`Hapus ${category.name}`}
              onClick={() => setDeleteOpen(true)}
              className="size-11 shrink-0 rounded-xl text-destructive"
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      </div>

      <TextError>{rename.error?.message}</TextError>

      {category.builtin ? null : (
        <DeleteSheet
          category={category}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
    </div>
  );
}

function DeleteSheet({
  category,
  open,
  onOpenChange,
}: {
  category: ReportCategory;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const remove = useMutation(service.report.delete.category);

  async function confirm() {
    const result = await remove.mutate(category.id);
    if (Either.isRight(result)) onOpenChange(false);
  }

  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Hapus kategori?"
      description="Kategori yang dihapus tidak bisa digunakan lagi."
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 flex-[2]"
            disabled={remove.pending}
            onClick={() => void confirm()}
          >
            Hapus
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <Trash2 aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold">{category.name}</p>
            <p className="text-xs text-muted-foreground">Kategori buatan sendiri</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Laporan yang sudah ada tidak berubah. Kategori hanya dipakai untuk baris berikutnya.
        </p>
        <TextError>{remove.error?.message}</TextError>
      </div>
    </PhoneSheet>
  );
}

function AddCategorySheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const add = useMutation((next: string) => service.report.add.category(next));

  async function submit() {
    const next = name.trim();
    if (next === "") return;
    const result = await add.mutate(next);
    if (Either.isLeft(result)) return;
    setName("");
    onOpenChange(false);
  }

  return (
    <PhoneSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setName("");
        onOpenChange(next);
      }}
      title="Tambah kategori"
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-[2]"
            disabled={add.pending || name.trim() === ""}
            onClick={() => void submit()}
          >
            Tambah
          </Button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Nama kategori</span>
          <Input
            name="name"
            placeholder="Contoh: Tips, Bahan Bakar"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            className="min-h-11 w-full rounded-xl text-base"
            aria-autocomplete="list"
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Arti sebuah baris di laporan, misalnya Penyesuaian, Tips, atau Bahan Bakar.
        </p>
        {name.trim() === "" ? (
          <p className="text-xs text-muted-foreground">
            Isi nama kategori untuk mengaktifkan tombol Tambah.
          </p>
        ) : null}
        <TextError>{add.error?.message}</TextError>
      </form>
    </PhoneSheet>
  );
}

function LoadingList() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat kategori">
      <Skeleton className="h-4 w-32" />
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Skeleton className="h-11 w-full rounded-xl" />
            <div className="flex justify-between">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-11 w-24 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
