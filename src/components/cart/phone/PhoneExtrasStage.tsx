import { useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { useDebounce } from "use-debounce";
import { ChevronRight, Plus, ReceiptText, Search, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { InputPercent } from "~/components/ui/input-percent";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { PhoneCompactEmpty } from "./PhoneCompact";
import { cn } from "~/lib/utils";
import { generateId } from "~/lib/random";
import { DUAL_FLAG, SEARCH_DELAY, type ValueKind } from "~/lib/constants";
import { recalcExtras } from "~/lib/purchase";
import { getExtraIndex, searchExtras } from "~/lib/search/extras";
import { rupiah } from "~/components/cart/util-rupiah";
import { useExtraPresets } from "~/components/cart/use-extra-presets";
import type { Extra, ExtraPreset } from "~/components/cart/types";
import { PhoneCurrencyField, PhoneTextField } from "./PhoneFields";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";

const KIND_LABELS: Record<ValueKind, string> = { number: "Angka", percent: "Persen" };

function signedRupiah(value: Decimal, fix = 0): string {
  return value.isNegative() ? `-${rupiah(value.abs(), fix)}` : rupiah(value, fix);
}

function blankExtra(): Extra {
  return { id: generateId(), name: "", kind: "number", value: 0, flag: 0 };
}

function matchPresets(presets: ExtraPreset[], query: string): ExtraPreset[] {
  if (query.trim() === "") return [];
  const hits = searchExtras(getExtraIndex(presets), query);
  if (hits.length === 0) return [];
  const byId = new Map(presets.map((preset) => [preset.id, preset]));
  const results: ExtraPreset[] = [];
  for (const hit of hits) {
    const preset = byId.get(hit.id);
    if (preset !== undefined) results.push(preset);
  }
  return results;
}

/** Stage two of both phone carts: charges on the whole record. */
export function PhoneExtrasStage({
  mode,
  extras,
  subtotal,
  fix = 0,
  presets: presetOverride,
  onChange,
}: {
  mode: "sale" | "purchase";
  extras: Extra[];
  subtotal: Decimal;
  fix?: number;
  presets?: ExtraPreset[];
  onChange: (extras: Extra[]) => void;
}) {
  const [input, setInput] = useState("");
  const [query] = useDebounce(input, SEARCH_DELAY);
  const searchRef = useRef<HTMLInputElement>(null);
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "extras"));
  const livePresets = useExtraPresets();
  const presets = presetOverride ?? livePresets;
  const results = useMemo(() => matchPresets(presets, query), [presets, query]);
  const effects = useMemo(() => recalcExtras(extras, subtotal), [extras, subtotal]);
  const typed = input.trim();
  const shown = typed !== "";
  const settled = typed !== "" && query.trim() === typed;
  const showDual = mode === "sale";

  function patchExtra(id: string, patch: Partial<Extra>) {
    onChange(extras.map((extra) => (extra.id === id ? { ...extra, ...patch } : extra)));
  }

  function addExtra(extra: Extra) {
    onChange([...extras, extra]);
  }

  function addPreset(preset: ExtraPreset) {
    addExtra({
      id: generateId(),
      name: preset.name,
      kind: preset.kind,
      value: preset.value,
      flag: preset.flag,
    });
    setInput("");
    searchRef.current?.focus();
  }

  function insertManual() {
    addExtra(blankExtra());
    setInput("");
  }

  function removeExtra(id: string) {
    onChange(extras.filter((extra) => extra.id !== id));
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="relative z-20 flex h-10 w-full shrink-0 items-stretch border-y border-border bg-background">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={searchRef}
          type="search"
          aria-label="Cari biaya tambahan"
          placeholder="Cari biaya tambahan..."
          value={input}
          onChange={(event) => setInput(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !settled) return;
            event.preventDefault();
            if (results[0] !== undefined) addPreset(results[0]);
          }}
          className="h-10 min-w-0 flex-1 rounded-none border-0 bg-transparent pr-2 pl-8 text-sm shadow-none focus-visible:ring-0"
        />
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col"
        aria-hidden={shown || undefined}
        inert={shown ? true : undefined}
      >
        <button
          type="button"
          aria-label="Manual"
          onClick={insertManual}
          className="flex min-h-10 w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-primary/5 px-2 py-1.5 text-left text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold">
            <Plus className="size-4" />
            Manual
          </span>
          <span className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
            <span className="truncate">{mode === "sale" ? "Tambah biaya manual" : "Tambah biaya pembelian manual"}</span>
            <ChevronRight className="size-3.5 shrink-0" />
          </span>
        </button>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div className="flex flex-col">
                <div className="flex h-8 items-center justify-between gap-2 border-b border-border bg-card px-2 text-[11px]">
                  <span className="text-muted-foreground select-none">Subtotal Barang</span>
                  <span className="text-xs font-semibold tabular-nums">{rupiah(subtotal, fix)}</span>
                </div>
    
                {extras.length === 0 ? (
                  <div className="mt-2 border-y border-border bg-card">
                    <PhoneCompactEmpty
                      icon={<ReceiptText className="size-4" />}
                      title="Belum ada biaya tambahan"
                      description={
                        mode === "sale"
                          ? "Tambahkan ongkir, kemasan, atau biaya lain pada penjualan ini."
                          : "Tambahkan ongkir, kemasan, atau biaya lain untuk pembelian ini."
                      }
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 pt-2">
                    {extras.map((extra, index) => {
                      const effect = effects[index];
                      const eff = effect?.eff ?? new Decimal(0);
                      const dual = (extra.flag & DUAL_FLAG) !== 0;
                      return (
                        <article
                          key={extra.id}
                          role="group"
                          aria-label={`Biaya ${extra.name.trim() === "" ? index + 1 : extra.name}`}
                          className="flex flex-col gap-2 rounded-none border border-border bg-card p-2 text-card-foreground"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <h3 className="truncate text-[13px] leading-tight font-medium">
                                {extra.name.trim() === "" ? "Biaya tambahan" : extra.name}
                              </h3>
                              <p className="text-[10px] leading-tight text-muted-foreground">Biaya tambahan</p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-8 shrink-0 rounded-none border border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                              aria-label={`Hapus biaya ${extra.name.trim() === "" ? index + 1 : extra.name}`}
                              title="Hapus biaya"
                              onClick={() => removeExtra(extra.id)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
    
                          <PhoneTextField
                            label="Nama"
                            value={extra.name}
                            placeholder="Nama biaya"
                            compact
                            onCommit={(name) => patchExtra(extra.id, { name })}
                          />
    
                          {extra.kind === "number" ? (
                            <PhoneCurrencyField
                              label="Nilai"
                              value={extra.value}
                              allowNegative
                              compact
                              onValueChange={(value) => patchExtra(extra.id, { value })}
                            />
                          ) : (
                            <label className="flex min-w-0 flex-col gap-0.5">
                              <span className="text-[10px] leading-none text-muted-foreground select-none">
                                Nilai
                              </span>
                              <div className="flex h-9 min-w-0 items-center rounded-none border border-border bg-background px-2">
                                <InputPercent
                                  aria-label="Nilai biaya"
                                  value={extra.value}
                                  min={-100}
                                  max={100}
                                  placeholder="0"
                                  onValueChange={(value) => patchExtra(extra.id, { value })}
                                  className="text-sm"
                                />
                              </div>
                            </label>
                          )}
    
                          <label className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-[10px] leading-none text-muted-foreground select-none">
                              Tipe
                            </span>
                            <Select
                              value={extra.kind}
                              onValueChange={(kind) =>
                                patchExtra(extra.id, { kind: kind as ValueKind })
                              }
                            >
                              <SelectTrigger
                                aria-label="Tipe"
                                className="h-9 w-full min-w-0 rounded-none border border-border bg-background px-2 text-sm"
                              >
                                <SelectValue>{KIND_LABELS[extra.kind]}</SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  <SelectItem value="number">Angka</SelectItem>
                                  <SelectItem value="percent">Persen</SelectItem>
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </label>
    
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[10px] text-muted-foreground select-none">Efektif</span>
                            <span className="text-[11px] font-semibold tabular-nums text-primary">
                              {signedRupiah(eff, fix)}
                            </span>
                          </div>
    
                          {showDual ? (
                            <div className="flex flex-col gap-1">
                              <span className="text-[10px] leading-none text-muted-foreground select-none">
                                Perlakuan
                              </span>
                              <div
                                role="radiogroup"
                                aria-label="Perlakuan biaya"
                                className="grid h-8 grid-cols-2 divide-x divide-border border border-border"
                              >
                                <button
                                  type="button"
                                  role="radio"
                                  aria-checked={!dual}
                                  onClick={() =>
                                    patchExtra(extra.id, { flag: extra.flag & ~DUAL_FLAG })
                                  }
                                  className={cn(
                                    "h-full text-xs font-medium transition-colors",
                                    !dual
                                      ? "bg-foreground text-background"
                                      : "text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  Biasa
                                </button>
                                <button
                                  type="button"
                                  role="radio"
                                  aria-checked={dual}
                                  onClick={() =>
                                    patchExtra(extra.id, { flag: extra.flag | DUAL_FLAG })
                                  }
                                  className={cn(
                                    "h-full text-xs font-medium transition-colors",
                                    dual
                                      ? "bg-foreground text-background"
                                      : "text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  Dual
                                </button>
                              </div>
                              <p className="text-[10px] text-muted-foreground">
                                Dual: dihitung di total dan ringkasan.
                              </p>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
        </div>
      </div>

      {shown ? (
        <div className="absolute inset-x-0 top-10 bottom-0 z-10 flex flex-col overflow-y-auto bg-background">
              <div className="flex flex-col">
                {!settled ? (
                  <p className="px-2 py-2 text-xs text-muted-foreground">Mencari biaya tambahan…</p>
                ) : results.length === 0 ? (
                  <div className="border-y border-border bg-card">
                    <PhoneCompactEmpty
                      icon={<Search className="size-4" />}
                      title="Biaya tidak ditemukan"
                      description={`Tidak ada biaya untuk "${typed}". Coba kata lain atau tambah manual.`}
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex h-[18px] items-center px-2 text-[10px] text-muted-foreground tabular-nums">
                      {results.length} hasil
                    </div>
                    <div className="flex flex-col divide-y divide-border border-y border-border">
                      {results.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          aria-label={`Tambah biaya ${preset.name}`}
                          onClick={() => addPreset(preset)}
                          className="flex min-h-10 w-full items-center justify-between gap-2 rounded-none bg-card px-2 py-2 text-left transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <span className="min-w-0 truncate text-[13px] font-medium">{preset.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {preset.kind === "percent"
                              ? `${preset.value}%`
                              : rupiah(preset.value, fix)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
        </div>
      ) : null}
    </div>
  );
}
