import { InputCurrency } from "~/components/ui/input-currency";
import { InputPercent } from "~/components/ui/input-percent";
import { Input } from "~/components/ui/input";
import { FieldError } from "~/components/ui/field";
import { rupiah } from "~/components/cart/util-rupiah";
import type { Extra } from "~/services/extra";
import type { useExtraForm } from "../use-extra-form";
import { KIND_LABEL, type Kind } from "../util-extra-options";
import { PhoneField, PhoneSegmented, PhoneSwitch } from "../../Product/phone/ui";

type ExtraFormApi = ReturnType<typeof useExtraForm>["form"];

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "percent", label: "Persen" },
  { value: "number", label: "Angka" },
];

export function extraValueText(extra: Pick<Extra, "kind" | "value">): string {
  return extra.kind === "percent"
    ? `${extra.value.toLocaleString("id-ID")}%`
    : rupiah(extra.value);
}

export function extraKindLabel(extra: Pick<Extra, "kind">): string {
  return KIND_LABEL[extra.kind];
}

export function extraImpactLabel(extra: Pick<Extra, "kind">): string {
  return extra.kind === "percent" ? "Dihitung dari total" : "Ditambahkan ke total";
}

export function PhoneExtraFields({
  form,
  disabled,
}: {
  form: ExtraFormApi;
  disabled: boolean;
}) {
  return (
    <section className="flex flex-col border-y border-border bg-card">
      <div className="border-b border-border px-3 py-2">
        <h2 className="text-base font-semibold">Detail biaya</h2>
      </div>
      <div className="flex flex-col gap-3 p-3">
        <form.Field name="name">
          {(field) => (
            <PhoneField label="Nama" htmlFor="phone-extra-name">
              <Input
                id="phone-extra-name"
                type="text"
                name={field.name}
                placeholder="Ongkir, Biaya kemasan, …"
                value={field.state.value}
                onBlur={field.handleBlur}
                disabled={disabled}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                className="h-11 w-full min-w-0 rounded-none border-border"
                required
              />
              <FieldError errors={field.state.meta.errors} className="text-xs" />
            </PhoneField>
          )}
        </form.Field>

        <form.Field name="kind">
          {(field) => (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Jenis</span>
              <PhoneSegmented
                value={field.state.value}
                options={KIND_OPTIONS}
                onChange={(kind) => {
                  if (!disabled) field.handleChange(kind);
                }}
                ariaLabel="Jenis"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Persen dihitung dari total; angka ditambahkan apa adanya.
              </p>
            </div>
          )}
        </form.Field>

        <form.Subscribe selector={(state) => state.values.kind}>
          {(kind) => (
            <form.Field name="value">
              {(field) => (
                <PhoneField
                  label="Nilai Awal"
                  hint={
                    kind === "number"
                      ? "Rupiah tetap, ditambahkan ke total."
                      : "Persen dari total berjalan, antara -100 dan 100."
                  }
                >
                  <div className="flex min-h-11 min-w-0 items-center gap-1 rounded-none border border-border bg-background px-3 focus-within:ring-1 focus-within:ring-ring">
                    {kind === "number" ? (
                      <>
                        <span className="shrink-0 text-sm text-muted-foreground">Rp</span>
                        <InputCurrency
                          value={field.state.value}
                          onValueChange={field.handleChange}
                          allowNegative
                          disabled={disabled}
                          placeholder="0"
                          className="h-11 min-w-0 flex-1 bg-transparent px-0 text-base tabular-nums shadow-none outline-none"
                        />
                      </>
                    ) : (
                      <InputPercent
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        min={-100}
                        max={100}
                        disabled={disabled}
                        placeholder="0"
                        className="h-11 min-w-0 flex-1 bg-transparent px-0 text-base tabular-nums shadow-none outline-none"
                      />
                    )}
                  </div>
                  <FieldError errors={field.state.meta.errors} className="text-xs" />
                </PhoneField>
              )}
            </form.Field>
          )}
        </form.Subscribe>

        <form.Field name="dual">
          {(field) => (
            <div className="flex min-h-14 items-center justify-between gap-3 rounded-none border border-border bg-background p-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">Dual</span>
                <span className="text-xs text-muted-foreground">
                  Catat juga sebagai pengeluaran
                </span>
              </div>
              <PhoneSwitch
                checked={field.state.value}
                onCheckedChange={(checked) => {
                  if (!disabled) field.handleChange(checked);
                }}
                disabled={disabled}
                label="Dual — catat juga sebagai pengeluaran"
              />
            </div>
          )}
        </form.Field>
      </div>
    </section>
  );
}
