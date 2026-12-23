import { useState } from "react";
import { Effect } from "effect";
import { Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { NotFound } from "~/components/NotFound";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { useBack, useLocation } from "~/services/route/react";
import { useUser } from "~/hooks/use-user";
import { service } from "~/services";
import type { Extra } from "~/services/extra";
import { pageData } from "../data";
import { KIND_LABEL } from "../util-extra-options";
import { useExtraForm } from "../use-extra-form";
import { PhoneExtraFields, extraValueText } from "./PhoneExtraForm";

export function PhoneExtraDetailPage({ id }: { id: string }) {
  return (
    <pageData.Provider sources={{ extras: service.extra.get.changes }}>
      <main className="flex h-full min-h-0 w-full flex-col overflow-hidden">
        <pageData.Gate
          keys={["extras"]}
          pulse={<Loading />}
          error={(error) => (
            <PhoneErrorState
              title="Biaya lainnya gagal dimuat"
              description="Data biaya ini belum bisa dibaca. Coba lagi sebentar."
              detail={error.message}
            />
          )}
        >
          {({ extras }) => {
            const extra = extras.find((item) => item.id === id);
            if (extra === undefined) return <NotFound />;
            return <DetailBody extra={extra} />;
          }}
        </pageData.Gate>
      </main>
    </pageData.Provider>
  );
}

function DetailBody({ extra }: { extra: Extra }) {
  const role = useUser().role;
  if (role === "admin") return <EditForm extra={extra} />;
  return <ReadOnlyInfo extra={extra} />;
}

function Loading() {
  return (
    <div className="flex flex-col gap-3 px-4 py-3" aria-busy="true" aria-label="Memuat biaya">
      <Skeleton className="h-4 w-48 rounded" />
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-20 rounded" />
          <Skeleton className="h-11 w-full rounded-none" />
        </div>
      ))}
    </div>
  );
}

function EditForm({ extra }: { extra: Extra }) {
  const { form, error } = useExtraForm(extra);
  const back = useBack("/extras");
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `extra:${extra.id}`));
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const result = await Effect.runPromise(service.extra.delete.byId(extra.id).pipe(Effect.either));
    setDeleting(false);
    if (result._tag === "Left") {
      setDeleteError(result.left.message);
      return;
    }
    setDeleteOpen(false);
    back();
  }

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex h-full min-h-0 flex-col overflow-hidden"
      >
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="flex flex-col gap-3 pb-2">
            <p className="text-xs text-muted-foreground">
              Perubahan berlaku untuk transaksi berikutnya.
            </p>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <PhoneExtraFields form={form} disabled={isSubmitting} />
              )}
            </form.Subscribe>
            <TextError>{error}</TextError>
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 h-11 w-full justify-start gap-2 rounded-none border border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                Hapus biaya ini
              </Button>
              <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
                Transaksi lama tidak berubah. Nama biaya ini akan dikonfirmasi sebelum dihapus.
              </p>
            </div>
          </div>
        </div>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <div className="flex shrink-0 gap-2 border-t-2 border-foreground bg-background px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-none border border-border"
                disabled={isSubmitting}
                onClick={back}
              >
                Batal
              </Button>
              <Button type="submit" className="min-h-11 flex-1 rounded-none border border-border" disabled={isSubmitting}>
                Simpan
                <Spinner when={isSubmitting} />
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>

      <PhoneSheet
        open={deleteOpen}
        onOpenChange={(open) => {
          if (deleting) return;
          if (!open) setDeleteError(null);
          setDeleteOpen(open);
        }}
        title="Hapus biaya?"
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-none border border-border"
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
              className="min-h-11 flex-1 rounded-none border border-border"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              Hapus
              <Spinner when={deleting} />
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Kamu akan menghapus:</p>
          <div className="flex items-center gap-3 rounded-none border bg-background p-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-none bg-destructive/10 text-destructive">
              <Trash2 className="size-5" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="break-words text-sm font-medium">{extra.name}</span>
              <span className="text-xs text-muted-foreground">
                {KIND_LABEL[extra.kind]} · {extraValueText(extra)}
              </span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Transaksi lama tidak berubah.</p>
          <TextError>{deleteError}</TextError>
        </div>
      </PhoneSheet>
    </>
  );
}

function ReadOnlyInfo({ extra }: { extra: Extra }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <section className="flex flex-col gap-3 rounded-none border bg-card p-4">
        <h2 className="text-base font-semibold">Info biaya lainnya</h2>
        <Row label="Nama" value={extra.name} />
        <Row label="Jenis" value={KIND_LABEL[extra.kind]} />
        <Row label="Nilai" value={extraValueText(extra)} />
      </section>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t pt-3 text-sm first:border-t-0 first:pt-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="break-words text-right font-medium">{value}</span>
    </div>
  );
}
