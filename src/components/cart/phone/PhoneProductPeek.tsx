import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Effect, Stream } from "effect";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageOff,
  Package,
  X,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { useQuery } from "~/components/Loader";
import { useInertApp } from "~/components/cart/use-inert-app";
import { swipeStep, type ViewerImage } from "~/components/ImageViewer";
import { useImageUrl } from "~/hooks/use-image";
import { getProductKind } from "~/lib/constants";
import { formatDate } from "~/lib/date";
import { cn } from "~/lib/utils";
import { rupiah } from "~/components/cart/util-rupiah";
import { Link } from "~/services/route/react";
import { service } from "~/services";
import { isPublished, type Mime, type ProductFull, type Stock } from "~/services/product";

export type PhonePeekCombo = {
  name: string;
  summary: string;
  price: string;
  stock: number;
  extraNames: string[];
  components: { name: string; quantity: number; unit: number }[];
};

export type PhonePeekTarget = {
  tab: "gambar" | "detail";
  productId: string | null;
  listingId: string | null;
  cover: { name: string; mime: Mime } | null;
  name: string;
  combo: PhonePeekCombo | null;
};

type PeekTab = "gambar" | "detail";

/** Phone-only product/combo peek sheet: Gambar carousel + read-only Detail. */
export function PhoneProductPeek({
  target,
  onClose,
}: {
  target: PhonePeekTarget | null;
  onClose: () => void;
}) {
  const open = target !== null;
  useInertApp(open);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {target === null ? null : (
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <PeekContent target={target} onClose={onClose} />
        </DialogPrimitive.Portal>
      )}
    </DialogPrimitive.Root>
  );
}

function PeekContent({ target, onClose }: { target: PhonePeekTarget; onClose: () => void }) {
  const [tab, setTab] = useState<PeekTab>(target.tab);
  const combo = target.combo;
  const isCombo = combo !== null;
  const unavailable = !isCombo && target.productId === null && target.listingId === null;

  const galleryRes = useQuery(
    () =>
      isCombo || target.productId === null
        ? Stream.fromEffect(Effect.succeed<ProductFull | null>(null))
        : service.product.get.changesFull.pipe(
            Stream.map((products) => products.find((item) => item.id === target.productId) ?? null),
          ),
    [target.productId, isCombo],
  );

  const detailRes = useQuery(
    () =>
      Stream.fromEffect(
        isCombo
          ? Effect.succeed<ProductFull | null>(null)
          : target.productId !== null
            ? service.product.get.byId(target.productId)
            : target.listingId !== null
              ? service.product.get.byListing(target.listingId)
              : Effect.succeed<ProductFull | null>(null),
      ),
    [target.productId, target.listingId, isCombo],
  );

  const galleryProduct = galleryRes.type === "success" ? galleryRes.data : null;
  const detailProduct = detailRes.type === "success" ? detailRes.data : null;
  const detailFailed = detailRes.type === "error";
  const detailLoading =
    !isCombo && !unavailable && !detailFailed && detailRes.type !== "success";

  const shownProduct = detailProduct ?? galleryProduct;
  const name = combo?.name ?? shownProduct?.name ?? target.name;

  const gallerySource = galleryProduct ?? detailProduct;
  const galleryImages: ViewerImage[] =
    gallerySource !== null && gallerySource.images.length > 0
      ? gallerySource.images
      : target.cover !== null
        ? [target.cover]
        : [];
  const hasImages = galleryImages.length > 0;
  const galleryFailed = galleryRes.type === "error" && gallerySource === null;
  const galleryLoading =
    !isCombo && galleryRes.type !== "success" && galleryRes.type !== "error" && gallerySource === null;

  useEffect(() => {
    if (!hasImages && tab !== "detail") setTab("detail");
  }, [hasImages, tab]);

  const effectiveTab: PeekTab = hasImages ? tab : "detail";

  const gallerySubtitle = galleryFailed
    ? "Daftar gambar produk tidak bisa dimuat."
    : galleryLoading
      ? "Memuat gambar…"
      : galleryImages.length === 0
        ? "Belum ada gambar"
        : galleryImages.length === 1
          ? "1 gambar"
          : `${galleryImages.length} gambar · geser atau panah untuk berpindah`;

  const detailBase = combo !== null
    ? `${combo.components.length} listing · ${combo.stock} pcs`
    : unavailable
      ? "Detail produk tidak tersedia."
      : detailFailed
        ? "Produk tidak bisa dimuat."
        : detailProduct !== null
          ? `${detailProduct.listings.length} listing · ${detailProduct.stock} pcs · modal ${rupiah(detailProduct.capital)}`
          : null;
  const detailSubtitle =
    detailBase !== null
      ? hasImages
        ? detailBase
        : `Tanpa gambar · ${detailBase}`
      : !hasImages && detailLoading
        ? "Tanpa gambar"
        : null;

  const showFooter = effectiveTab === "detail" && detailProduct !== null && !isCombo;

  return (
    <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] w-full flex-col rounded-t-[20px] border-t bg-background text-foreground shadow-xl outline-none">
      <div className="flex shrink-0 flex-col">
        <div className="flex flex-col gap-1 px-3 pt-2">
          <span
            aria-hidden="true"
            className="mx-auto mb-1 h-1 w-10 rounded-full bg-muted-foreground/30"
          />
          <div className="flex min-h-11 items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <DialogPrimitive.Title className="truncate text-[15px] font-semibold">
                  {name}
                </DialogPrimitive.Title>
                {shownProduct !== null && !isPublished(shownProduct) ? (
                  <span className="shrink-0 border border-border bg-foreground/10 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Tidak terbit
                  </span>
                ) : null}
              </div>
              <DialogPrimitive.Description className="truncate text-[10px] text-muted-foreground">
                {effectiveTab === "gambar" ? (
                  gallerySubtitle
                ) : detailSubtitle !== null ? (
                  detailSubtitle
                ) : detailLoading ? (
                  <span className="inline-block h-2.5 w-36 animate-pulse bg-muted align-middle" />
                ) : (
                  ""
                )}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="Tutup"
              className="flex size-11 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
        </div>

        {hasImages ? (
          <div
            role="tablist"
            aria-label="Tampilan produk"
            className="grid shrink-0 grid-cols-2 border-b border-border"
          >
            {(["gambar", "detail"] as const).map((key, index) => {
              const active = effectiveTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`phone-peek-tab-${key}`}
                  aria-selected={active}
                  aria-controls={`phone-peek-panel-${key}`}
                  onClick={() => setTab(key)}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    setTab(key === "gambar" ? "detail" : "gambar");
                  }}
                  className={cn(
                    "relative flex min-h-10 items-center justify-center border-b-[3px] text-xs leading-none transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    active
                      ? "border-foreground font-semibold text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {key === "gambar" ? "Gambar" : "Detail"}
                  {index === 0 ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 right-0 h-3.5 w-px -translate-y-1/2 bg-border"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div
        role={hasImages ? "tabpanel" : undefined}
        id={hasImages ? `phone-peek-panel-${effectiveTab}` : undefined}
        aria-labelledby={hasImages ? `phone-peek-tab-${effectiveTab}` : undefined}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {effectiveTab === "gambar" ? (
          <PeekImageViewer images={galleryImages} label={name} />
        ) : (
          <PeekDetail
            target={target}
            combo={target.combo}
            product={detailProduct}
            failed={detailFailed}
            loading={detailLoading}
            unavailable={unavailable}
          />
        )}
      </div>

      {showFooter ? (
        <div className="shrink-0 border-t border-border bg-background px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          <Button
            asChild
            variant="outline"
            className="h-10 min-h-10 w-full rounded-none border border-border text-xs"
          >
            <Link to={`/products/${detailProduct.id}`} behavior="push" onClick={onClose}>
              <ExternalLink className="size-4" />
              Buka detail produk
            </Link>
          </Button>
        </div>
      ) : null}
    </DialogPrimitive.Content>
  );
}

function PeekImageViewer({ images, label }: { images: ViewerImage[]; label: string }) {
  const count = images.length;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const key = images.map((image) => image.name).join("\n");

  useEffect(() => {
    setIndex(0);
    setDirection(1);
  }, [key]);

  const active = count === 0 ? -1 : Math.min(index, count - 1);
  const shown = active === -1 ? null : (images[active] ?? null);

  function move(step: number) {
    if (step === 0 || count < 2) return;
    const next = Math.max(0, Math.min(active + step, count - 1));
    if (next === active) return;
    setDirection(step < 0 ? -1 : 1);
    setIndex(next);
  }

  function select(position: number) {
    if (position === active) return;
    setDirection(position > active ? 1 : -1);
    setIndex(Math.max(0, Math.min(position, count - 1)));
  }

  function handleDragEnd(_event: unknown, info: PanInfo) {
    move(swipeStep(info.offset.x, info.velocity.x));
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (count < 2) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        move(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        move(1);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={label}
      className="flex min-h-0 flex-col"
    >
      <div className="relative flex h-[300px] shrink-0 items-center justify-center overflow-hidden border-y border-border bg-muted/30 select-none">
        {shown === null ? (
          <div className="flex flex-col items-center gap-1 text-muted-foreground">
            <ImageOff className="size-8 text-muted-foreground/40" />
            <p className="text-sm">Belum ada gambar.</p>
          </div>
        ) : (
          <AnimatePresence initial={false} custom={direction}>
            <motion.div
              key={shown.name}
              custom={direction}
              initial={{ x: direction > 0 ? 40 : -40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: direction > 0 ? -40 : 40, opacity: 0 }}
              transition={{ duration: 0.18 }}
              drag={count > 1 ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragEnd={handleDragEnd}
              className="flex size-full items-center justify-center"
            >
              <PeekImage
                image={shown}
                label={`Gambar ${active + 1} dari ${count}`}
                className="size-full object-contain"
              />
            </motion.div>
          </AnimatePresence>
        )}

        {count > 1 ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Gambar sebelumnya"
              className="absolute top-1/2 left-2 size-10 -translate-y-1/2 rounded-none border border-border bg-background/90 text-foreground hover:bg-background"
              disabled={active <= 0}
              onClick={() => move(-1)}
            >
              <ChevronLeft className="size-5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Gambar berikutnya"
              className="absolute top-1/2 right-2 size-10 -translate-y-1/2 rounded-none border border-border bg-background/90 text-foreground hover:bg-background"
              disabled={active === count - 1}
              onClick={() => move(1)}
            >
              <ChevronRight className="size-5" />
            </Button>
            <span
              aria-hidden="true"
              className="absolute right-2 bottom-2 border border-border bg-background px-2 py-0.5 text-[11px] tabular-nums"
            >
              {active + 1} / {count}
            </span>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto p-2">
          {images.map((image, position) => (
            <PeekThumb
              key={image.name}
              image={image}
              number={position + 1}
              selected={position === active}
              onSelect={() => select(position)}
            />
          ))}
          <span className="ml-auto shrink-0 self-end pb-0.5 text-[10px] text-muted-foreground">
            geser
          </span>
        </div>
      ) : null}
    </div>
  );
}

function PeekImage({
  image,
  label,
  className,
}: {
  image: ViewerImage;
  label: string;
  className?: string;
}) {
  const url = useImageUrl(image.name, image.mime);
  if (url === null) return <Skeleton className="size-full" />;
  return <img src={url} alt={label} draggable={false} className={className} />;
}

function PeekThumb({
  image,
  number,
  selected,
  onSelect,
}: {
  image: ViewerImage;
  number: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const url = useImageUrl(image.name, image.mime);
  return (
    <button
      type="button"
      aria-label={`Gambar ${number}`}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-none bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        selected ? "border-2 border-foreground" : "border border-border",
      )}
    >
      {url !== null ? (
        <img src={url} alt="" draggable={false} className="size-full object-cover" />
      ) : (
        <Package className="size-4 text-muted-foreground/40" />
      )}
    </button>
  );
}

function PeekDetail({
  target,
  combo,
  product,
  failed,
  loading,
  unavailable,
}: {
  target: PhonePeekTarget;
  combo: PhonePeekCombo | null;
  product: ProductFull | null;
  failed: boolean;
  loading: boolean;
  unavailable: boolean;
}) {
  if (combo !== null) {
    return (
      <div className="flex flex-col gap-2 px-2 py-2">
        <PeekSection title="Komponen">
          {combo.components.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">Belum ada listing.</p>
          ) : (
            <div className="flex flex-col divide-y divide-border border border-border">
              {combo.components.map((component, index) => (
                <div key={index} className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <span className="min-w-0 truncate text-[11px] font-medium">{component.name}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                    ×{component.quantity} · {component.unit} pcs
                  </span>
                </div>
              ))}
            </div>
          )}
        </PeekSection>
        <PeekSection title="Tambahan">
          {combo.extraNames.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">Tidak ada biaya tambahan.</p>
          ) : (
            <div className="flex flex-col divide-y divide-border border border-border">
              {combo.extraNames.map((extra, index) => (
                <div key={index} className="px-2 py-1.5 text-[11px]">
                  {extra}
                </div>
              ))}
            </div>
          )}
        </PeekSection>
        <PeekSection title="Ringkasan">
          <div className="flex flex-col divide-y divide-border border border-border text-[11px]">
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="text-muted-foreground">Harga</span>
              <span className="font-medium tabular-nums">{combo.price}</span>
            </div>
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="text-muted-foreground">Stok</span>
              <span className="font-medium tabular-nums">{combo.stock} pcs</span>
            </div>
            {combo.summary.trim() === "" ? null : (
              <div className="px-2 py-1.5 text-muted-foreground">{combo.summary}</div>
            )}
          </div>
        </PeekSection>
      </div>
    );
  }

  if (unavailable) {
    return (
      <p className="px-2 py-3 text-xs text-muted-foreground">
        Detail produk tidak tersedia untuk baris ini.
      </p>
    );
  }

  if (failed) {
    return (
      <p className="px-2 py-3 text-xs text-muted-foreground">
        Detail produk tidak bisa dimuat. Produk mungkin sudah dihapus.
      </p>
    );
  }

  if (loading || product === null) return <PeekDetailSkeleton />;

  return (
    <div className="flex flex-col gap-2 px-2 py-2">
      <PeekSection
        title="Listing"
        hint={product.listings.length > 1 ? `${product.listings.length} satuan` : undefined}
      >
        {product.listings.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Belum ada listing.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border border border-border">
            {product.listings.map((listing) => {
              const active = listing.id === target.listingId;
              return (
                <div
                  key={listing.id}
                  className={cn("flex flex-col gap-0.5 px-2 py-1.5", active && "bg-primary/5")}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 truncate text-[11px] font-medium">{listing.name}</span>
                    {active ? (
                      <span className="shrink-0 bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        Di keranjang
                      </span>
                    ) : null}
                    {listing.kind === "" ? null : (
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {getProductKind(listing.kind)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="min-w-0 truncate font-mono text-[10px] text-muted-foreground">
                      {listing.code ?? "tanpa kode"}
                    </span>
                    <span className="shrink-0">
                      {rupiah(listing.price)}{" "}
                      <span className="text-muted-foreground">×{listing.unit}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PeekSection>

      <PeekSection title="Properti">
        {product.properties.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Belum ada properti.</p>
        ) : (
          <dl className="flex flex-col divide-y divide-border border border-border text-[11px]">
            {product.properties.map((property) => (
              <div
                key={property.id}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 px-2 py-1.5"
              >
                <dt className="truncate text-muted-foreground">{property.key}</dt>
                <dd className="truncate">{property.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </PeekSection>

      <PeekSection title="Stok" hint={`${product.stock} pcs tersedia`}>
        {product.stocks.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Belum ada lot stok.</p>
        ) : (
          <PeekStockLots stocks={product.stocks} />
        )}
      </PeekSection>

      <PeekSection title="Catatan">
        <div className="border border-border px-2 py-1.5">
          {product.note.trim() === "" ? (
            <p className="text-[11px] text-muted-foreground">Tidak ada catatan.</p>
          ) : (
            <p className="text-[11px] break-words whitespace-pre-wrap">{product.note}</p>
          )}
        </div>
      </PeekSection>
    </div>
  );
}

function PeekStockLots({ stocks }: { stocks: Stock[] }) {
  const numbered = stocks.map((stock, index) => ({ stock, lot: index + 1 }));
  const held = numbered.filter((row) => row.stock.value > 0);
  const latest = numbered.reduce((newest, row) =>
    row.stock.updatedAt > newest.stock.updatedAt ? row : newest,
  );
  const rows = held.length > 0 ? held : [latest];

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-col divide-y divide-border border border-border text-[11px] tabular-nums">
        {rows.map(({ stock, lot }) => (
          <div key={stock.id} className="flex flex-col gap-0.5 px-2 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Lot {lot}</span>
              <span className="font-medium">{stock.value} pcs</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Modal / pcs</span>
              <span>{rupiah(stock.capital)}</span>
            </div>
            <span className="text-[10px] text-muted-foreground">
              {formatDate(stock.createdAt)}
            </span>
          </div>
        ))}
      </div>
      {held.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">
          Semua lot kosong — yang terakhir diperbarui.
        </p>
      ) : null}
    </div>
  );
}

function PeekDetailSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-2 py-2">
      {["Listing", "Properti", "Stok", "Catatan"].map((title, index) => (
        <div key={title} className="flex flex-col gap-1">
          <span className="text-xs font-semibold">{title}</span>
          <div className="flex flex-col gap-1 border border-border p-2">
            {Array.from({ length: index === 0 ? 2 : index === 3 ? 1 : 2 }).map((_, row) => (
              <Skeleton key={row} className="h-4 w-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PeekSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold">{title}</h3>
        {hint === undefined ? null : (
          <span className="truncate text-[10px] text-muted-foreground">{hint}</span>
        )}
      </div>
      {children}
    </section>
  );
}
