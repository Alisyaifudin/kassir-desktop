import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Effect } from "effect";
import Decimal from "decimal.js";
import {
  ImagePlus,
  Minus,
  Package,
  PackageOpen,
  Plus,
  Search as SearchIcon,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { DiscountDialog } from "~/components/cart/z-Discount";
import type { Line as CartLine } from "~/components/cart/types";
import { rupiah } from "~/components/cart/util-rupiah";
import { useImageUrl } from "~/hooks/use-image";
import { image } from "~/lib/image";
import { generateId } from "~/lib/random";
import { lineDiscountTotal, lineGrandTotal, purchaseTotal, recalcExtras } from "~/lib/purchase";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { useBack, useLocation } from "~/services/route/react";
import { service } from "~/services";
import type { Combo, ComboCover, ComboInput } from "~/services/combo";
import type { Extra } from "~/services/extra";
import type { Listing } from "~/services/listing";
import {
  deriveComboDiscounts,
  type ComboComponentDraft,
  type ComboDiscountDraft,
} from "../Form/types";
import { PhoneIconButton, PhoneSegmented, PhoneSwitch } from "../../Product/phone/ui";

const MAX_COVER_SIZE = 10 * 1e6;

type Stage = "listing" | "extra";

function coverMime(type: string): ComboCover["mime"] | null {
  return type === "image/png" || type === "image/jpeg" || type === "image/webp" ? type : null;
}

function withBlankDiscount(discounts: ComboDiscountDraft[]): ComboDiscountDraft[] {
  const rows = discounts.filter((discount) => discount.value !== 0);
  if (discounts.length > 0 && discounts.at(-1)?.value === 0 && rows.length === discounts.length - 1) {
    return discounts;
  }
  return [...rows, { id: generateId(), value: 0, kind: "percent" }];
}

function extraValueText(extra: Extra): string {
  return extra.kind === "percent"
    ? `${extra.value.toLocaleString("id-ID")}%`
    : rupiah(extra.value);
}

function signedRupiah(value: Decimal): string {
  return value.isNegative() ? `-${rupiah(value.abs())}` : rupiah(value);
}

export function PhoneComboForm({
  combo,
  listings,
  extras,
  onCreated,
  onDeleted,
}: {
  combo?: Combo;
  listings: Listing[];
  extras: Extra[];
  onCreated: (id: string) => void;
  onDeleted?: () => void;
}) {
  const editingId = combo?.id ?? null;
  const back = useBack("/combos");
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `combo-form:${editingId ?? "new"}`));
  const [name, setName] = useState(combo?.name ?? "");
  const [active, setActive] = useState(combo?.active ?? true);
  const [components, setComponents] = useState<ComboComponentDraft[]>(
    () =>
      combo?.components.map(({ listingId, quantity, discounts }) => ({
        listingId,
        quantity,
        discounts: withBlankDiscount(
          discounts.map(({ id, value, kind }) => ({ id, value, kind })),
        ),
      })) ?? [],
  );
  const [extraIds, setExtraIds] = useState<string[]>(
    () => combo?.extras.map(({ extraId }) => extraId) ?? [],
  );
  const [savedCover, setSavedCover] = useState<ComboCover | null>(combo?.cover ?? null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [clearCover, setClearCover] = useState(false);
  const [stage, setStage] = useState<Stage>("listing");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [discountFor, setDiscountFor] = useState<string | null>(null);

  const listingById = useMemo(
    () => new Map(listings.map((listing) => [listing.id, listing])),
    [listings],
  );
  const extraById = useMemo(
    () => new Map(extras.map((extra) => [extra.id, extra])),
    [extras],
  );
  const savedCoverUrl = useImageUrl(savedCover?.name ?? null, savedCover?.mime ?? null);
  const [draftCoverUrl, setDraftCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    if (coverFile === null) {
      setDraftCoverUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setDraftCoverUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const subtotal = useMemo(
    () =>
      components.reduce((total, component) => {
        const listing = listingById.get(component.listingId);
        if (listing === undefined) return total;
        const discounts = deriveComboDiscounts(
          listing.price,
          component.quantity,
          component.discounts,
        );
        return total.plus(
          lineGrandTotal({ price: listing.price, qty: component.quantity, discounts }),
        );
      }, new Decimal(0)),
    [components, listingById],
  );
  const selectedExtras = useMemo(
    () =>
      extraIds.flatMap((id) => {
        const extra = extraById.get(id);
        return extra === undefined ? [] : [extra];
      }),
    [extraIds, extraById],
  );
  const missingListing = components.some((component) => !listingById.has(component.listingId));
  const missingExtra = extraIds.some((id) => !extraById.has(id));
  const invalidQuantity = components.some(
    (component) => !Number.isInteger(component.quantity) || component.quantity < 1,
  );
  const extraEffects = useMemo(() => {
    if (missingListing || missingExtra) return new Map<string, Decimal>();
    const effects = recalcExtras(selectedExtras, subtotal);
    return new Map(
      selectedExtras.flatMap((extra, index) => {
        const effect = effects[index];
        return effect === undefined ? [] : [[extra.id, effect.eff] as const];
      }),
    );
  }, [selectedExtras, subtotal, missingListing, missingExtra]);
  const grand = missingListing || missingExtra ? null : purchaseTotal(selectedExtras, subtotal);
  const coverUrl = draftCoverUrl ?? (clearCover ? null : savedCoverUrl);
  const saveDisabled =
    saving || components.length === 0 || missingListing || missingExtra || invalidQuantity;
  const discountCount = components.filter((component) =>
    component.discounts.some((discount) => discount.value !== 0),
  ).length;
  const itemCount = components.length + extraIds.length;

  const discountLine = useMemo<CartLine | null>(() => {
    if (discountFor === null) return null;
    const listing = listingById.get(discountFor);
    const component = components.find((item) => item.listingId === discountFor);
    if (listing === undefined || component === undefined) return null;
    return {
      id: listing.id,
      name: listing.name,
      code: listing.code ?? "",
      unit: listing.unit,
      price: listing.price,
      qty: component.quantity,
      discounts: deriveComboDiscounts(
        listing.price,
        component.quantity,
        component.discounts,
      ),
    };
  }, [discountFor, listingById, components]);

  function addListing(listingId: string) {
    if (components.some((component) => component.listingId === listingId)) return;
    setError("");
    setComponents((current) => [
      ...current,
      { listingId, quantity: 1, discounts: withBlankDiscount([]) },
    ]);
  }

  function changeDiscounts(listingId: string, discounts: ComboDiscountDraft[]) {
    setError("");
    setComponents((current) =>
      current.map((component) =>
        component.listingId === listingId ? { ...component, discounts } : component,
      ),
    );
  }

  function changeQuantity(listingId: string, quantity: number) {
    const safeQuantity = Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0;
    setError("");
    setComponents((current) =>
      current.map((component) => {
        if (component.listingId !== listingId) return component;
        const discounts = component.discounts.map((discount) =>
          discount.kind === "pcs"
            ? { ...discount, value: Math.min(discount.value, safeQuantity) }
            : discount,
        );
        return { ...component, quantity: safeQuantity, discounts };
      }),
    );
  }

  function removeListing(listingId: string) {
    setError("");
    setComponents((current) => current.filter((component) => component.listingId !== listingId));
  }

  function addExtra(extraId: string) {
    if (extraIds.includes(extraId)) return;
    setError("");
    setExtraIds((current) => [...current, extraId]);
  }

  function removeExtra(extraId: string) {
    setError("");
    setExtraIds((current) => current.filter((id) => id !== extraId));
  }

  function chooseCover(file: File | undefined) {
    if (file === undefined) return;
    if (file.size > MAX_COVER_SIZE) {
      setError("Ukuran gambar maksimum 10 MB.");
      return;
    }
    if (coverMime(file.type) === null) {
      setError("Format gambar harus PNG, JPEG, atau WebP.");
      return;
    }
    setError("");
    setCoverFile(file);
    setClearCover(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveDisabled) return;
    setSaving(true);
    setError("");
    let uploadedName: string | null = null;
    try {
      let cover = clearCover ? null : savedCover;
      if (coverFile !== null) {
        const mime = coverMime(coverFile.type);
        if (mime === null) throw new Error("Format gambar harus PNG, JPEG, atau WebP.");
        const fileName = `${generateId()}-${coverFile.name.replace(/\s+/g, "-")}`;
        const stored = await Effect.runPromise(image.save(coverFile, fileName, mime));
        uploadedName = stored.name;
        cover = { name: stored.name, mime: stored.mime };
      }
      const input: ComboInput = {
        name: name.trim(),
        active,
        cover,
        components: components.map(({ listingId, quantity, discounts }) => ({
          listingId,
          quantity,
          discounts: discounts.map(({ value, kind }) => ({ value, kind })),
        })),
        extraIds,
      };
      if (editingId === null) {
        const id = await Effect.runPromise(service.combo.add(input));
        uploadedName = null;
        onCreated(id);
        return;
      }
      await Effect.runPromise(service.combo.set.info(editingId, input));
      uploadedName = null;
      setSavedCover(cover);
      setCoverFile(null);
      setClearCover(false);
      setError("");
    } catch (cause) {
      if (uploadedName !== null) {
        await Effect.runPromise(service.image.release(uploadedName)).catch(() => undefined);
      }
      setError(cause instanceof Error ? cause.message : "Gagal menyimpan combo.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteCombo() {
    if (editingId === null || saving) return;
    setSaving(true);
    setError("");
    try {
      await Effect.runPromise(service.combo.delete.byId(editingId));
      onDeleted?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menghapus combo.");
    } finally {
      setSaving(false);
    }
  }

  const needle = query.trim().toLowerCase();
  const selectedListingIds = useMemo(
    () => new Set(components.map((component) => component.listingId)),
    [components],
  );
  const listingMatches = useMemo(() => {
    if (needle === "") return [];
    return listings
      .filter(
        (listing) =>
          !selectedListingIds.has(listing.id) &&
          (listing.name.toLowerCase().includes(needle) ||
            listing.productName.toLowerCase().includes(needle) ||
            (listing.code ?? "").toLowerCase().includes(needle)),
      )
      .slice(0, 20);
  }, [listings, selectedListingIds, needle]);
  const listingSuggestions = useMemo(
    () => listings.filter((listing) => !selectedListingIds.has(listing.id)).slice(0, 2),
    [listings, selectedListingIds],
  );
  const selectedExtraIds = useMemo(() => new Set(extraIds), [extraIds]);
  const extraMatches = useMemo(() => {
    if (needle === "") return [];
    return extras
      .filter(
        (extra) =>
          !selectedExtraIds.has(extra.id) && extra.name.toLowerCase().includes(needle),
      )
      .slice(0, 20);
  }, [extras, selectedExtraIds, needle]);
  const extraSuggestions = useMemo(
    () => extras.filter((extra) => !selectedExtraIds.has(extra.id)).slice(0, 2),
    [extras, selectedExtraIds],
  );

  return (
    <>
      <form
        onSubmit={(event) => void save(event)}
        className="flex h-full min-h-0 flex-col overflow-hidden"
        aria-busy={saving}
      >
        <fieldset disabled={saving} className="contents">
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <div className="flex flex-col gap-3 pb-2">
              <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
                Nama kombo
                <Input
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                  required
                  placeholder="cth. Paket Kopi Hemat"
                  className="h-11 w-full min-w-0 rounded-none"
                />
              </label>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 gap-1.5 px-3 text-sm rounded-none border border-border"
                  onClick={() => setSettingsOpen(true)}
                >
                  <Settings2 className="size-4" />
                  Pengaturan
                </Button>
                <div className="min-w-0 flex-1">
                  <PhoneSegmented
                    value={stage}
                    options={[
                      { value: "listing", label: `Listing (${components.length})` },
                      { value: "extra", label: `Extra (${extraIds.length})` },
                    ]}
                    onChange={(next) => {
                      setStage(next);
                      setQuery("");
                    }}
                    ariaLabel="Tahap penyusunan combo"
                  />
                </div>
              </div>

              {stage === "listing" ? (
                <div className="flex flex-col gap-3">
                  <div className="relative flex min-w-0 items-center">
                    <SearchIcon
                      className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.currentTarget.value)}
                      placeholder="Cari listing..."
                      className="h-11 w-full min-w-0 rounded-none pl-10 pr-12 text-base"
                      aria-label="Cari listing"
                    />
                    {query !== "" ? (
                      <button
                        type="button"
                        aria-label="Hapus pencarian"
                        onClick={() => setQuery("")}
                        className="absolute right-0 flex size-11 items-center justify-center rounded-none text-muted-foreground"
                      >
                        <X className="size-5" />
                      </button>
                    ) : null}
                  </div>

                  {needle !== "" ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>{listingMatches.length} listing ditemukan</span>
                        <span>Pilih untuk menambah</span>
                      </div>
                      {listingMatches.length === 0 ? (
                        <p className="rounded-none border border-dashed bg-muted/20 p-6 text-center text-sm text-muted-foreground">
                          Tidak ada listing yang cocok.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-2">
                          {listingMatches.map((listing) => (
                            <li
                              key={listing.id}
                              className="flex min-w-0 items-center gap-3 rounded-none border bg-card p-3"
                            >
                              <span className="flex size-11 shrink-0 items-center justify-center rounded-none bg-primary/5 text-primary">
                                <Package className="size-5" aria-hidden="true" />
                              </span>
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="line-clamp-2 break-words text-sm font-medium">
                                  {listing.name}
                                </span>
                                <span className="truncate text-xs text-muted-foreground">
                                  {listing.code ?? "Tanpa kode"}
                                </span>
                                <span className="text-sm font-medium text-primary tabular-nums">
                                  {rupiah(listing.price)}
                                </span>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1.5">
                                <span className="rounded-none bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                                  Stok {listing.stock}
                                </span>
                                <Button
                                  type="button"
                                  className="min-h-11 px-3 text-sm rounded-none border border-border"
                                  aria-label={`Tambah ${listing.name}`}
                                  onClick={() => {
                                    addListing(listing.id);
                                    setQuery("");
                                  }}
                                >
                                  <Plus className="size-4" />
                                  Tambah
                                </Button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        Pilih listing untuk menambahkannya ke combo.
                      </p>
                    </>
                  ) : components.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 rounded-none border border-dashed bg-muted/20 px-4 py-8 text-center">
                      <span className="flex size-14 items-center justify-center rounded-none bg-primary/5 text-primary">
                        <PackageOpen className="size-7" aria-hidden="true" />
                      </span>
                      <div className="flex flex-col gap-1">
                        <p className="text-base font-semibold">Belum ada listing</p>
                        <p className="text-sm text-muted-foreground">
                          Cari listing di atas untuk mulai menyusun combo.
                        </p>
                      </div>
                      {listingSuggestions.length > 0 ? (
                        <div className="flex w-full flex-col items-center gap-2">
                          <p className="text-xs text-muted-foreground">Coba tambahkan cepat:</p>
                          <div className="flex flex-wrap justify-center gap-2">
                            {listingSuggestions.map((listing) => (
                              <Button
                                key={listing.id}
                                type="button"
                                variant="outline"
                                className="min-h-11 max-w-full px-3 text-sm rounded-none border border-border"
                                onClick={() => addListing(listing.id)}
                              >
                                <span className="truncate">{listing.name}</span>
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      <p className="text-[11px] text-muted-foreground">
                        Item yang ditambahkan akan tampil di sini.
                      </p>
                    </div>
                  ) : (
                    <>
                      <ul className="flex flex-col gap-2.5">
                        {components.map((component) => {
                          const listing = listingById.get(component.listingId);
                          const discounts =
                            listing === undefined
                              ? []
                              : deriveComboDiscounts(
                                  listing.price,
                                  component.quantity,
                                  component.discounts,
                                );
                          const discountTotal =
                            listing === undefined
                              ? new Decimal(0)
                              : lineDiscountTotal({ discounts });
                          const total =
                            listing === undefined
                              ? new Decimal(0)
                              : lineGrandTotal({
                                  price: listing.price,
                                  qty: component.quantity,
                                  discounts,
                                });
                          const percentTotal = component.discounts
                            .filter((discount) => discount.kind === "percent")
                            .reduce((sum, discount) => sum + discount.value, 0);
                          const discountLabel =
                            percentTotal !== 0
                              ? `${percentTotal}%`
                              : discountTotal.gt(0)
                                ? rupiah(discountTotal)
                                : "0%";
                          return (
                            <li
                              key={component.listingId}
                              className="flex flex-col gap-3 rounded-none border bg-card p-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                  <span className="line-clamp-2 break-words text-sm font-medium">
                                    {listing?.name ?? "Listing tidak tersedia"}
                                  </span>
                                  <span className="truncate text-xs text-muted-foreground">
                                    {listing === undefined
                                      ? "—"
                                      : `${listing.productName} · stok ${listing.stock}`}
                                  </span>
                                </div>
                                <PhoneIconButton
                                  label={`Hapus ${listing?.name ?? "listing"} dari combo`}
                                  onClick={() => removeListing(component.listingId)}
                                >
                                  <X className="size-5" />
                                </PhoneIconButton>
                              </div>
                              <div className="flex min-w-0 items-center justify-between gap-2">
                                <div className="flex shrink-0 items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="size-11 rounded-none border border-border"
                                    aria-label={`Kurangi jumlah ${listing?.name ?? "listing"}`}
                                    disabled={component.quantity <= 1}
                                    onClick={() =>
                                      changeQuantity(
                                        component.listingId,
                                        Math.max(1, component.quantity - 1),
                                      )
                                    }
                                  >
                                    <Minus className="size-4" />
                                  </Button>
                                  <span className="min-w-8 text-center text-sm font-medium tabular-nums">
                                    {component.quantity}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="size-11 rounded-none border border-border"
                                    aria-label={`Tambah jumlah ${listing?.name ?? "listing"}`}
                                    onClick={() =>
                                      changeQuantity(component.listingId, component.quantity + 1)
                                    }
                                  >
                                    <Plus className="size-4" />
                                  </Button>
                                </div>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-11 min-w-0 px-2.5 text-xs rounded-none border border-border"
                                  aria-label={`Atur diskon ${listing?.name ?? "listing"}`}
                                  onClick={() => setDiscountFor(component.listingId)}
                                >
                                  <span className="truncate">Diskon {discountLabel}</span>
                                </Button>
                                <span className="shrink-0 text-sm font-semibold tabular-nums">
                                  {rupiah(total)}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full text-sm rounded-none border border-border"
                        onClick={() => {
                          setStage("extra");
                          setQuery("");
                        }}
                      >
                        + Tambah listing atau tambahan
                      </Button>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="relative flex min-w-0 items-center">
                    <SearchIcon
                      className="pointer-events-none absolute left-3 size-5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.currentTarget.value)}
                      placeholder="Cari biaya atau potongan..."
                      className="h-11 w-full min-w-0 rounded-none pl-10 pr-12 text-base"
                      aria-label="Cari biaya atau potongan"
                    />
                    {query !== "" ? (
                      <button
                        type="button"
                        aria-label="Hapus pencarian"
                        onClick={() => setQuery("")}
                        className="absolute right-0 flex size-11 items-center justify-center rounded-none text-muted-foreground"
                      >
                        <X className="size-5" />
                      </button>
                    ) : null}
                  </div>

                  {needle !== "" ? (
                    <>
                      {extraMatches.length === 0 ? (
                        <p className="rounded-none border border-dashed bg-muted/20 p-6 text-center text-sm text-muted-foreground">
                          Tidak ada biaya atau potongan yang cocok.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-2">
                          {extraMatches.map((extra) => (
                            <li
                              key={extra.id}
                              className="flex min-w-0 items-center gap-3 rounded-none border bg-card p-3"
                            >
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="line-clamp-2 break-words text-sm font-medium">
                                  {extra.name}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {extra.kind === "percent" ? "Persen" : "Angka"}
                                </span>
                              </div>
                              <span className="shrink-0 text-sm tabular-nums">
                                {extraValueText(extra)}
                              </span>
                              <Button
                                type="button"
                                className="min-h-11 shrink-0 px-3 text-sm rounded-none border border-border"
                                aria-label={`Tambah ${extra.name}`}
                                onClick={() => {
                                  addExtra(extra.id);
                                  setQuery("");
                                }}
                              >
                                <Plus className="size-4" />
                                Tambah
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  ) : extraIds.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 rounded-none border border-dashed bg-muted/20 px-4 py-8 text-center">
                      <span className="flex size-14 items-center justify-center rounded-none bg-primary/5 text-primary">
                        <PackageOpen className="size-7" aria-hidden="true" />
                      </span>
                      <div className="flex flex-col gap-1">
                        <p className="text-base font-semibold">Belum ada tambahan</p>
                        <p className="text-sm text-muted-foreground">
                          Cari biaya atau potongan di atas untuk menyusunnya.
                        </p>
                      </div>
                      {extraSuggestions.length > 0 ? (
                        <div className="flex flex-wrap justify-center gap-2">
                          {extraSuggestions.map((extra) => (
                            <Button
                              key={extra.id}
                              type="button"
                              variant="outline"
                              className="min-h-11 max-w-full px-3 text-sm rounded-none border border-border"
                              onClick={() => addExtra(extra.id)}
                            >
                              <span className="truncate">{extra.name}</span>
                            </Button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {extraIds.map((extraId) => {
                        const extra = extraById.get(extraId);
                        const effect = extraEffects.get(extraId);
                        return (
                          <li
                            key={extraId}
                            className="flex min-w-0 items-center gap-3 rounded-none border bg-card p-3"
                          >
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="break-words text-sm font-medium">
                                {extra?.name ?? "Biaya atau potongan tidak tersedia"}
                              </span>
                              <span className="break-words text-xs text-muted-foreground">
                                {extra === undefined
                                  ? "—"
                                  : `${extraValueText(extra)} · ${extra.kind === "percent" ? "Persen" : "Angka"}`}
                                {effect === undefined ? "" : ` · Efek ${signedRupiah(effect)}`}
                              </span>
                            </div>
                            <PhoneIconButton
                              label={`Hapus ${extra?.name ?? "tambahan"} dari combo`}
                              onClick={() => removeExtra(extraId)}
                            >
                              <Trash2 className="size-5" />
                            </PhoneIconButton>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Combo berisi listing dan tambahan dengan harga total.
                  </p>
                </div>
              )}

              {error !== "" ? (
                <div role="alert">
                  <TextError>{error}</TextError>
                </div>
              ) : null}
            </div>
          </div>
        </fieldset>

        <footer className="shrink-0 border-t-2 border-foreground bg-background px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="truncate text-2xl font-bold leading-tight tabular-nums">
                {grand === null ? "—" : rupiah(grand)}
              </span>
              <span className="truncate text-[11px] text-muted-foreground">
                {itemCount} item{discountCount > 0 ? ` · ${discountCount} diskon` : ""}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {editingId !== null ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive rounded-none"
                  aria-label="Hapus combo"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="size-5" />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="min-h-11 px-3 text-sm rounded-none border border-border"
                onClick={back}
                disabled={saving}
              >
                Batal
              </Button>
              <Button
                type="submit"
                className="min-h-11 min-w-20 px-4 text-sm rounded-none border border-border"
                disabled={saveDisabled}
                title={
                  components.length === 0
                    ? "Tambahkan minimal satu listing untuk menyimpan."
                    : undefined
                }
              >
                Simpan
                <Spinner when={saving} />
              </Button>
            </div>
          </div>
        </footer>
      </form>

      <PhoneSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title="Pengaturan combo"
        description="Atur ketersediaan combo di pencarian Toko dan foto sampulnya."
        footer={
          <Button
            type="button"
            className="min-h-11 w-full rounded-none border border-border"
            onClick={() => setSettingsOpen(false)}
            disabled={saving}
          >
            Selesai
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">Tersedia di pencarian Toko</span>
              <span className="text-xs text-muted-foreground">
                {active ? "Combo tampil di kasir" : "Combo disembunyikan dari kasir"}
              </span>
            </div>
            <PhoneSwitch
              checked={active}
              onCheckedChange={setActive}
              disabled={saving}
              label="Tersedia di pencarian Toko"
            />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-base font-semibold">Foto combo</legend>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-none border bg-muted/30">
                {coverUrl === null ? (
                  <PackageOpen className="size-8 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <img
                    src={coverUrl}
                    alt="Pratinjau foto combo"
                    className="size-full object-cover"
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-none border px-3 text-sm hover:bg-accent">
                  <ImagePlus className="size-4" />
                  Pilih foto
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={saving}
                    onChange={(event) => {
                      chooseCover(event.currentTarget.files?.[0]);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>
                {savedCover !== null || coverFile !== null ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 text-sm rounded-none border border-border"
                    disabled={saving}
                    onClick={() => {
                      setCoverFile(null);
                      setClearCover(true);
                    }}
                  >
                    Hapus foto
                  </Button>
                ) : null}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              PNG, JPEG, atau WebP; maksimum 10 MB.
            </p>
          </fieldset>
          {error !== "" ? <TextError>{error}</TextError> : null}
        </div>
      </PhoneSheet>

      <PhoneSheet
        open={confirmDelete}
        onOpenChange={(open) => {
          if (saving) return;
          setConfirmDelete(open);
        }}
        title="Hapus combo"
        footer={
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="destructive"
              className="min-h-12 w-full rounded-none border border-border"
              disabled={saving}
              onClick={() => void deleteCombo()}
            >
              Hapus {combo?.name ?? "combo"}
              <Spinner when={saving} />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full rounded-none border border-border"
              disabled={saving}
              onClick={() => setConfirmDelete(false)}
            >
              Batal
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Hapus {combo?.name ?? "combo ini"} dari pencarian Toko? Riwayat transaksi yang sudah
            dibuat tidak berubah. Foto sampul yang tidak dipakai gambar lain ikut terhapus.
          </p>
          <div className="rounded-none border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            Tindakan ini tidak bisa dibatalkan.
          </div>
          {error !== "" ? <TextError>{error}</TextError> : null}
        </div>
      </PhoneSheet>

      <DiscountDialog
        open={discountFor !== null}
        onOpenChange={(open) => {
          if (!open) setDiscountFor(null);
        }}
        line={discountLine}
        onChange={(discounts) => {
          if (discountFor === null) return;
          changeDiscounts(
            discountFor,
            discounts.map(({ id, value, kind }) => ({ id, value, kind })),
          );
        }}
      />
    </>
  );
}
