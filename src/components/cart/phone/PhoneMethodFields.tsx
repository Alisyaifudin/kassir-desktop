import { Plus, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { InputCurrency } from "~/components/ui/input-currency";
import {
  METHOD_BASE_ID,
  METHOD_NAMES,
  METHODS,
  type MethodKind,
} from "~/lib/constants";
import { generateId } from "~/lib/random";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import type { MethodCatalog } from "~/services/method";
import type { Draft, DraftMethod } from "~/services/transaction";
import { run } from "~/components/cart/run";
import { freeMethodId, kindExhausted, nextFreeKind } from "~/components/cart/method-kinds";
import { defaultMethodId } from "~/components/MethodPicker";
import { PhoneCurrencyField } from "./PhoneFields";

const VIRTUAL_ID = "__phone_virtual_method__";

function selectAmount(input: HTMLInputElement) {
  input.select();
  const reselect = () => {
    if (document.activeElement === input) input.select();
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(reselect);
  else window.setTimeout(reselect, 0);
}

/**
 * Labelled, stacked Metode / Sumber dana selects. The same kind→account model
 * as the shared MethodPicker, laid out for a phone and with each select named
 * above rather than by placeholder alone.
 */
export function PhoneMethodSelects({
  methodId,
  catalog,
  onChange,
  excludeMethodIds,
  disabled = false,
}: {
  methodId: string | null;
  catalog: MethodCatalog | null;
  onChange: (methodId: string) => void;
  excludeMethodIds?: readonly string[];
  disabled?: boolean;
}) {
  const taken = new Set(excludeMethodIds ?? []);
  const free = (id: string) => id === methodId || !taken.has(id);
  const method =
    catalog === null || methodId === null
      ? undefined
      : catalog.methods.find((candidate) => candidate.id === methodId);
  const kind: MethodKind = method?.kind ?? "cash";
  const accounts =
    catalog === null
      ? []
      : catalog.methods.filter(
          (candidate) =>
            candidate.kind === kind && candidate.name !== null && free(candidate.id),
        );
  const accountId = accounts.some((account) => account.id === methodId)
    ? (methodId ?? METHOD_BASE_ID[kind])
    : METHOD_BASE_ID[kind];
  const kinds =
    catalog === null
      ? METHODS
      : METHODS.filter(
          (candidate) => candidate === kind || !kindExhausted(catalog, candidate, taken),
        );
  const off = disabled || catalog === null;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[10px] leading-none text-muted-foreground select-none">Metode</span>
        <Select
          value={kind}
          disabled={off}
          onValueChange={(value) => {
            if (catalog === null) return;
            onChange(freeMethodId(catalog, value as MethodKind, taken));
          }}
        >
          <SelectTrigger
            aria-label="Metode"
            className="h-9 w-full min-w-0 rounded-none border border-border bg-background px-2 text-sm"
          >
            <SelectValue>{METHOD_NAMES[kind]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {kinds.map((candidate) => (
                <SelectItem key={candidate} value={candidate}>
                  {METHOD_NAMES[candidate]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>

      <label className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[10px] leading-none text-muted-foreground select-none">
          Sumber dana
        </span>
        <Select
          value={accountId}
          disabled={off || accounts.length === 0}
          onValueChange={onChange}
        >
          <SelectTrigger
            aria-label="Sumber dana"
            className="h-9 w-full min-w-0 rounded-none border border-border bg-background px-2 text-sm"
          >
            <SelectValue placeholder="Pilih kantong" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {accounts.length === 0 || free(METHOD_BASE_ID[kind]) ? (
                <SelectItem value={METHOD_BASE_ID[kind]}>Pilih kantong</SelectItem>
              ) : null}
              {accounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </label>
    </div>
  );
}

/**
 * The payment stage's fields: rounding, the numbered method rows and the add
 * method action. The summary sits outside, pinned above the checkout footer.
 */
export function PhonePaymentFields({
  draft,
  catalog,
  className,
}: {
  draft: Draft;
  catalog: MethodCatalog | null;
  className?: string;
}) {
  const virtual = draft.methods.length === 0;
  const virtualMethodId = catalog === null ? METHOD_BASE_ID.cash : defaultMethodId(catalog, "cash");
  const displayed: DraftMethod[] = virtual
    ? [{ id: VIRTUAL_ID, methodId: virtualMethodId, value: 0 }]
    : draft.methods;

  function setMethods(next: DraftMethod[]) {
    run(service.transaction.methods.set(draft.id, next));
  }

  function updateRow(id: string, patch: Partial<DraftMethod>) {
    if (id === VIRTUAL_ID) {
      setMethods([{ id: generateId(), methodId: virtualMethodId, value: 0, ...patch }]);
      return;
    }
    setMethods(draft.methods.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  const used = new Set(draft.methods.map((row) => row.methodId));
  if (draft.methods.length === 0) used.add(virtualMethodId);
  const nextKind = catalog === null ? null : nextFreeKind(catalog, used);

  function addMethod() {
    if (catalog === null || nextKind === null) return;
    const methodId = freeMethodId(catalog, nextKind, used);
    if (draft.methods.length === 0) {
      setMethods([
        { id: generateId(), methodId: virtualMethodId, value: 0 },
        { id: generateId(), methodId, value: 0 },
      ]);
      return;
    }
    setMethods([...draft.methods, { id: generateId(), methodId, value: 0 }]);
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div aria-hidden="true" className="h-0.5 w-full bg-foreground" />
      <section className="rounded-none border border-border bg-card text-card-foreground">
        <div className="flex h-9 items-center justify-between gap-2 px-2 py-1.5">
          <h2 className="text-xs font-semibold select-none">Pembayaran</h2>
          <span className="text-[10px] text-muted-foreground tabular-nums">
            {displayed.length} metode
          </span>
        </div>
        <div className="flex flex-col gap-2 border-t-2 border-foreground p-2">
          {catalog === null ? (
            <div
              role="status"
              aria-busy="true"
              className="rounded-none border border-border border-dashed bg-muted/30 p-2 text-xs text-muted-foreground"
            >
              Memuat metode pembayaran…
            </div>
          ) : null}

          {displayed.map((method, index) => {
            const others = displayed
              .filter((row) => row.id !== method.id)
              .map((row) => row.methodId);
            return (
              <div
                key={method.id}
                role="group"
                aria-label={`Metode ${index + 1}`}
                className={cn(
                  "flex flex-col gap-2",
                  index > 0 && "border-t-2 border-foreground pt-2",
                )}
              >
                <div className="flex min-h-6 items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold select-none">Metode {index + 1}</span>
                  {draft.methods.length > 1 && method.id !== VIRTUAL_ID ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 min-h-8 shrink-0 rounded-none border border-destructive px-2 text-xs text-destructive"
                      aria-label={`Hapus pembayaran ${index + 1}`}
                      title="Hapus pembayaran"
                      onClick={() =>
                        setMethods(draft.methods.filter((row) => row.id !== method.id))
                      }
                    >
                      <Trash2 className="size-4" />
                      <span>Hapus</span>
                    </Button>
                  ) : null}
                </div>

                <PhoneMethodSelects
                  methodId={method.methodId}
                  catalog={catalog}
                  excludeMethodIds={others}
                  disabled={catalog === null}
                  onChange={(methodId) => updateRow(method.id, { methodId })}
                />

                <label className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[10px] leading-none text-muted-foreground select-none">
                    Jumlah bayar
                  </span>
                  <div className="flex h-9 min-w-0 items-center rounded-none border border-border bg-background px-2">
                    <InputCurrency
                      aria-label={`Jumlah bayar metode ${index + 1}`}
                      value={method.value}
                      placeholder="0"
                      disabled={catalog === null}
                      onFocus={(event) => selectAmount(event.currentTarget)}
                      onPointerUp={(event) => selectAmount(event.currentTarget)}
                      onClick={(event) => selectAmount(event.currentTarget)}
                      onValueChange={(value) => updateRow(method.id, { value })}
                      className="text-sm"
                    />
                  </div>
                </label>
              </div>
            );
          })}

          <Button
            type="button"
            variant="outline"
            className="h-10 min-h-10 w-full rounded-none border border-border text-xs text-foreground"
            disabled={catalog === null || nextKind === null}
            onClick={addMethod}
          >
            <Plus className="size-4" />
            Tambah metode
          </Button>
          {catalog !== null && nextKind === null ? (
            <p className="text-[10px] text-muted-foreground">
              Semua metode sudah dipakai; satu transaksi memakai tiap metode sekali.
            </p>
          ) : null}
        </div>
      </section>

      <PhoneCurrencyField
        label="Pembulatan (opsional)"
        value={draft.rounding}
        allowNegative
        compact
        placeholder="0"
        onValueChange={(value) => run(service.transaction.set.rounding(draft.id, value))}
        helper={
          <span className="text-[10px] text-muted-foreground">
            Dibulatkan ke rupiah terdekat.
          </span>
        }
      />
    </div>
  );
}
