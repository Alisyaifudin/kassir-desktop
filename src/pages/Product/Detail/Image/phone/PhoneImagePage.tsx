import { useEffect, useState } from "react";
import { Effect } from "effect";
import { useBlocker } from "react-router";
import { ChevronLeft, ChevronRight, ImagePlus, Package, Plus, Trash2, X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { NotFound } from "~/components/NotFound";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useImageUrl } from "~/hooks/use-image";
import { useUser } from "~/hooks/use-user";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import type { ProductImage } from "~/services/product";
import { pageData } from "../../data";
import { useId } from "../../use-id";
import { useGallery, type GalleryItem } from "../use-gallery";
import { useSelected } from "../use-selected";
import { useChange } from "../use-change";

const MAX_GALLERY = 10;

export function PhoneImagePage() {
  const id = useId();
  return (
    <pageData.Gate
      keys={["products"]}
      pulse={<PhoneImageLoading />}
      error={(error) => (
        <PhoneErrorState
          title="Galeri produk gagal dimuat"
          description="Data gambar belum bisa dibaca. Coba lagi sebentar."
          detail={error.message}
        />
      )}
    >
      {({ products }) => {
        const product = products.find((item) => item.id === id);
        if (product === undefined) return <NotFound />;
        return <Wrapper productId={product.id} images={product.images} />;
      }}
    </pageData.Gate>
  );
}

function PhoneImageLoading() {
  return (
    <div className="flex flex-col gap-3 px-4 py-3" aria-busy="true" aria-label="Memuat gambar">
      <Skeleton className="h-[280px] w-full rounded-2xl" />
      <Skeleton className="h-5 w-32 rounded" />
      <div className="flex gap-2">
        <Skeleton className="size-20 rounded-xl" />
        <Skeleton className="size-20 rounded-xl" />
      </div>
    </div>
  );
}

function Wrapper({ productId, images }: { productId: string; images: ProductImage[] }) {
  const gallery = useGallery(productId, images);
  const [selected, setSelected] = useSelected(gallery.items);
  const [index, handlePrev, handleNext] = useChange(gallery.items);
  const role = useUser().role;
  const draft = selected?.draft ?? null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function addAndShow(files: File[]) {
    const added = gallery.add(files);
    if (added.length > 0) setSelected(added[0]);
  }

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      gallery.dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state === "blocked" && !gallery.dirty) blocker.proceed?.();
  }, [blocker, gallery.dirty]);

  async function deleteSelected() {
    if (selected === null || selected.draft !== null || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const removed = await Effect.runPromise(
      service.product.set.image.remove(productId, selected.id).pipe(Effect.either),
    );
    if (removed._tag === "Left") {
      setDeleteError(removed.left.message);
      setDeleting(false);
      return;
    }
    const file = await Effect.runPromise(service.image.release(selected.file).pipe(Effect.either));
    setDeleting(false);
    if (file._tag === "Left") {
      setDeleteError(file.left.message);
      return;
    }
    setDeleteOpen(false);
  }

  const hasItems = gallery.items.length > 0;
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `product:${productId}:image`));

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div className="flex flex-col gap-3 pb-2">
          {hasItems ? (
            <section className="relative flex min-h-[290px] items-center justify-center overflow-hidden rounded-2xl border bg-card">
              <PreviewImage item={selected} />
              {gallery.items.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Gambar sebelumnya"
                    disabled={index <= 0}
                    onClick={handlePrev}
                    className="absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border bg-background/90 text-foreground shadow-sm disabled:opacity-40"
                  >
                    <ChevronLeft className="size-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Gambar berikutnya"
                    disabled={index === gallery.items.length - 1}
                    onClick={handleNext}
                    className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border bg-background/90 text-foreground shadow-sm disabled:opacity-40"
                  >
                    <ChevronRight className="size-5" />
                  </button>
                </>
              ) : null}
              {draft !== null ? (
                <button
                  type="button"
                  aria-label="Buang gambar"
                  title="Buang gambar"
                  onClick={() => gallery.discard(draft)}
                  className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-full border border-destructive/30 bg-background/90 text-destructive shadow-sm"
                >
                  <X className="size-5" />
                </button>
              ) : selected !== null && role === "admin" ? (
                <button
                  type="button"
                  aria-label="Hapus gambar"
                  title="Hapus gambar"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteOpen(true);
                  }}
                  className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-full border border-destructive/30 bg-background/90 text-destructive shadow-sm"
                >
                  <Trash2 className="size-5" />
                </button>
              ) : null}
            </section>
          ) : (
            <section className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-4 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <ImagePlus className="size-8" aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="text-base font-semibold">Belum ada gambar</h2>
                <p className="text-sm text-muted-foreground">
                  Tambahkan foto agar produk tampil menarik di Toko.
                </p>
              </div>
              <FilePickButton onFiles={addAndShow} disabled={gallery.saving} full />
              <p className="text-xs text-muted-foreground">Belum ada gambar utama</p>
            </section>
          )}

          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Galeri ({gallery.items.length})</span>
            <span>Maks. {MAX_GALLERY} gambar</span>
          </div>

          <section className="flex flex-col gap-3 rounded-2xl border bg-card p-3">
            <div className="phone-scroll-x flex items-center gap-2">
              {gallery.items.map((item) => (
                <PhoneThumb
                  key={item.id}
                  item={item}
                  selected={selected?.id === item.id}
                  onSelect={() => setSelected(item.id)}
                />
              ))}
              <FilePickButton onFiles={addAndShow} disabled={gallery.saving} />
            </div>
            <p className="text-xs text-muted-foreground">
              Gambar pertama otomatis menjadi gambar utama.
            </p>
          </section>

          <p className="px-1 text-[11px] text-muted-foreground">
            Format PNG, JPEG, atau WebP · maks. 10 MB
          </p>
        </div>
      </div>

      {gallery.dirty ? (
        <div className="flex shrink-0 items-center gap-2 border-t bg-background px-4 py-3">
          <span className="min-w-0 flex-1 truncate text-sm text-destructive">Belum disimpan</span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={gallery.discardAll}
            disabled={gallery.saving}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="min-h-11 flex-1"
            onClick={() => void gallery.save()}
            disabled={gallery.saving}
          >
            Simpan
            <Spinner when={gallery.saving} />
          </Button>
        </div>
      ) : null}

      <PhoneSheet
        open={deleteOpen}
        onOpenChange={(open) => {
          if (deleting) return;
          if (!open) setDeleteError(null);
          setDeleteOpen(open);
        }}
        title="Hapus gambar"
        description="Gambar ini dihapus dari galeri produk."
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              disabled={deleting}
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(false);
              }}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1"
              disabled={deleting}
              onClick={() => void deleteSelected()}
            >
              Hapus
              <Spinner when={deleting} />
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-xl border bg-muted/30">
            <PreviewImage item={selected} />
          </div>
          <TextError>{deleteError}</TextError>
        </div>
      </PhoneSheet>

      <PhoneSheet
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
        title="Gambar belum disimpan"
        description={`${gallery.drafts.length} gambar belum disimpan. Simpan dulu sebelum pindah?`}
        footer={
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1"
                onClick={() => blocker.reset?.()}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={gallery.saving}
                onClick={() => gallery.discardAll()}
              >
                Buang
              </Button>
            </div>
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={gallery.saving}
              onClick={() => void gallery.save()}
            >
              Simpan
              <Spinner when={gallery.saving} />
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          {gallery.drafts.length} gambar belum disimpan. Simpan dulu sebelum pindah?
        </p>
      </PhoneSheet>
    </main>
  );
}

function FilePickButton({
  onFiles,
  disabled,
  full = false,
}: {
  onFiles: (files: File[]) => void;
  disabled: boolean;
  full?: boolean;
}) {
  if (full) {
    return (
      <label
        className={cn(
          "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <Plus className="size-5" aria-hidden="true" />
        Tambah gambar
        <input
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={disabled}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            if (files.length > 0) onFiles(files);
          }}
        />
      </label>
    );
  }
  return (
    <label
      className={cn(
        "flex size-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <Plus className="size-5" aria-hidden="true" />
      Tambah
      <input
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        disabled={disabled}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </label>
  );
}

function PhoneThumb({
  item,
  selected,
  onSelect,
}: {
  item: GalleryItem;
  selected: boolean;
  onSelect: () => void;
}) {
  const saved = useImageUrl(
    item.draft === null ? item.file : null,
    item.draft === null ? item.mime : null,
  );
  const href = item.draft !== null ? item.draft.href : saved;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label="Pilih gambar"
      aria-pressed={selected}
      className={cn(
        "size-20 shrink-0 overflow-hidden rounded-xl border bg-muted/30 p-0.5",
        selected && "ring-2 ring-primary",
        item.draft !== null && "border-destructive/40 bg-destructive/10",
      )}
    >
      {href === null ? (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <Package className="size-6" aria-hidden="true" />
        </span>
      ) : (
        <img src={href} alt="" className="size-full rounded-lg object-cover" draggable={false} />
      )}
    </button>
  );
}

function PreviewImage({ item }: { item: GalleryItem | null }) {
  const saved = useImageUrl(
    item?.draft === null ? (item?.file ?? null) : null,
    item?.draft === null ? (item?.mime ?? null) : null,
  );
  const href = item?.draft != null ? item.draft.href : saved;
  if (href === null) {
    return (
      <span className="flex size-24 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <ImagePlus className="size-8" aria-hidden="true" />
      </span>
    );
  }
  return <img className="max-h-[340px] w-full object-contain" src={href} alt="" />;
}
