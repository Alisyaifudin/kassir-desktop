import { useMutation } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { service } from "~/services";
import type { Info as InfoModel } from "~/services/info";
import { pageData } from "../Shop/data";
import { useUpdate } from "../Shop/use-update";
import { patchInfo } from "../Shop/util-patch-info";
import { PhoneCard, PhoneField, PhoneSwitchRow } from "./PhoneControls";

export function PhoneShopPage() {
  return (
    <pageData.Provider sources={{ info: service.info.changes }}>
      <ShopScreen />
    </pageData.Provider>
  );
}

function ShopScreen() {
  const refresh = pageData.useRefresh();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <pageData.Gate
        keys={["info"]}
        delay={0}
        pulse={<ShopLoading />}
        error={(error) => (
          <PhoneErrorState
            title="Identitas toko bermasalah"
            description="Data toko gagal dimuat."
            detail={error.message}
            onRetry={() => refresh("info")}
          />
        )}
      >
        {({ info }) => <ShopForm info={info} />}
      </pageData.Gate>
    </div>
  );
}

function ShopForm({ info }: { info: InfoModel }) {
  const { form, error } = useUpdate({
    owner: info.owner,
    address: info.address,
    header: info.header,
    footer: info.footer,
  });
  const cashier = useMutation(patchInfo);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      className="flex min-h-full flex-1 flex-col"
    >
      <div className="flex-1 space-y-4 px-4 py-4">
        <p className="text-sm text-muted-foreground">Identitas toko dan opsi kasir</p>
        <PhoneCard title="Identitas Toko">
          <form.Field name="owner">
            {(field) => (
              <PhoneField label="Nama Toko" htmlFor="phone-shop-owner">
                <Input
                  id="phone-shop-owner"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  disabled={field.form.state.isSubmitting}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  className="min-h-11 w-full rounded-xl"
                />
                {field.state.meta.errors.length > 0 ? (
                  <span className="text-xs text-destructive">
                    {field.state.meta.errors.map((err) => err?.message).join(", ")}
                  </span>
                ) : null}
              </PhoneField>
            )}
          </form.Field>
          <form.Field name="address">
            {(field) => (
              <PhoneField label="Alamat" htmlFor="phone-shop-address">
                <Input
                  id="phone-shop-address"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  disabled={field.form.state.isSubmitting}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  className="min-h-11 w-full rounded-xl"
                />
                {field.state.meta.errors.length > 0 ? (
                  <span className="text-xs text-destructive">
                    {field.state.meta.errors.map((err) => err?.message).join(", ")}
                  </span>
                ) : null}
              </PhoneField>
            )}
          </form.Field>
          <form.Field name="header">
            {(field) => (
              <PhoneField label="Deskripsi Atas" htmlFor="phone-shop-header">
                <Textarea
                  id="phone-shop-header"
                  rows={3}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  disabled={field.form.state.isSubmitting}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  className="rounded-xl"
                />
                {field.state.meta.errors.length > 0 ? (
                  <span className="text-xs text-destructive">
                    {field.state.meta.errors.map((err) => err?.message).join(", ")}
                  </span>
                ) : null}
              </PhoneField>
            )}
          </form.Field>
          <form.Field name="footer">
            {(field) => (
              <PhoneField label="Deskripsi Bawah" htmlFor="phone-shop-footer">
                <Textarea
                  id="phone-shop-footer"
                  rows={3}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  disabled={field.form.state.isSubmitting}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  className="rounded-xl"
                />
                {field.state.meta.errors.length > 0 ? (
                  <span className="text-xs text-destructive">
                    {field.state.meta.errors.map((err) => err?.message).join(", ")}
                  </span>
                ) : null}
              </PhoneField>
            )}
          </form.Field>
          <TextError>{error}</TextError>
        </PhoneCard>

        <PhoneCard title="Opsi Kasir">
          <PhoneSwitchRow
            label="Tampilkan Nama Kasir"
            description="Nama kasir tampil di struk dan riwayat"
            stateLabel={
              info.showCashier
                ? "Aktif — nama kasir tampil di struk"
                : "Nonaktif — nama kasir disembunyikan dari struk"
            }
            checked={info.showCashier}
            disabled={cashier.pending}
            onChange={(next) => void cashier.mutate({ showCashier: next })}
          />
          {cashier.pending ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Spinner when /> Menyimpan opsi kasir…
            </span>
          ) : null}
          <TextError>{cashier.error?.message ?? null}</TextError>
        </PhoneCard>
      </div>

      <div className="sticky bottom-0 z-10 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button type="submit" className="min-h-11 w-full" disabled={isSubmitting}>
              Simpan <Spinner when={isSubmitting} />
            </Button>
          )}
        </form.Subscribe>
      </div>
    </form>
  );
}

function ShopLoading() {
  return (
    <div className="flex min-h-full flex-1 flex-col" aria-busy="true" aria-label="Memuat identitas toko">
      <div className="flex-1 space-y-4 px-4 py-4">
        <p className="text-sm text-muted-foreground">Identitas toko dan opsi kasir</p>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="h-4 w-28 rounded bg-muted" />
          <div className="mt-3 flex flex-col gap-3">
            {["Nama Toko", "Alamat", "Deskripsi Atas", "Deskripsi Bawah"].map((label) => (
              <div key={label} className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">{label}</span>
                <div className="min-h-11 rounded-xl bg-muted" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="h-4 w-28 rounded bg-muted" />
          <div className="mt-3 min-h-14 rounded-xl bg-muted" />
        </div>
      </div>
      <div className="sticky bottom-0 border-t bg-background px-4 py-3">
        <div className="h-11 w-full rounded-md bg-muted" />
      </div>
    </div>
  );
}
