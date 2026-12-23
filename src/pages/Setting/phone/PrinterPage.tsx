import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { useMutation } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { service } from "~/services";
import type { Printer } from "~/services/printer";
import { pageData, printersSource } from "../Printer/data";
import { useChangePrinterName } from "../Printer/use-change-name";
import { useTestPrint } from "../Printer/use-test";
import { PhoneCard, PhoneField } from "./PhoneControls";

const PRESETS = [58, 80] as const;

export function PhonePrinterPage() {
  const sources = useMemo(
    () => ({ printer: service.printer.changes, printers: printersSource }),
    [],
  );
  return (
    <pageData.Provider sources={sources}>
      <PrinterScreen />
    </pageData.Provider>
  );
}

function PrinterScreen() {
  const refresh = pageData.useRefresh();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <pageData.Gate
        keys={["printer"]}
        delay={0}
        pulse={<PrinterLoading />}
        error={(error) => (
          <div className="px-4 py-4">
            <PhoneErrorState
              className="mx-0 my-0"
              title="Printer bermasalah"
              description="Pengaturan printer gagal dimuat."
              detail={error.message}
              onRetry={() => refresh("printer")}
            />
          </div>
        )}
      >
        {({ printer }) => (
          <PrinterBody printer={printer} refreshPrinters={() => refresh("printers")} />
        )}
      </pageData.Gate>
    </div>
  );
}

function PrinterBody({
  printer,
  refreshPrinters,
}: {
  printer: Printer;
  refreshPrinters: () => void;
}) {
  const [widthInput, setWidthInput] = useState(String(printer.width));
  const save = useMutation((next: Printer) => service.printer.set(next));
  const test = useTestPrint();

  useEffect(() => {
    setWidthInput(String(printer.width));
  }, [printer.width]);

  const parsed = Number(widthInput);
  const valid =
    widthInput.trim() !== "" && Number.isFinite(parsed) && parsed >= 1 && parsed <= 500;
  const dirty = widthInput !== String(printer.width);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || save.pending) return;
    await save.mutate({ ...printer, width: parsed });
  }

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4 px-4 py-4 pb-6">
        <p className="text-sm text-muted-foreground">Printer dan lebar kertas untuk struk</p>
        <PhoneCard title="Printer Terpilih" description="Pilih printer untuk mencetak struk">
        <pageData.Gate
          keys={["printers"]}
          delay={0}
          pulse={<Skeleton className="h-11 w-full rounded-xl" />}
          error={(error) => (
            <div className="flex flex-col gap-3">
              <PhoneErrorState
                className="mx-0 my-0"
                title="Gagal membaca daftar printer"
                description="Periksa koneksi lalu coba lagi."
                detail={error.message}
                onRetry={refreshPrinters}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Pilih manual</span>
                <PrinterPicker printer={printer} printers={fallbackPrinters(printer)} />
                <p className="text-xs text-muted-foreground">
                  Daftar printer tidak tersedia; pilih tipe thermal.
                </p>
              </div>
            </div>
          )}
        >
          {({ printers }) => (
            <PrinterPicker
              printer={printer}
              printers={printers.length > 0 ? printers : fallbackPrinters(printer)}
            />
          )}
        </pageData.Gate>
      </PhoneCard>

      <PhoneCard title="Lebar Struk" description="Ukuran kertas printer thermal">
        <form id="phone-printer-width-form" onSubmit={handleSave} className="flex flex-col gap-3">
          <PhoneField label="Lebar kertas (mm)" htmlFor="phone-printer-width">
            <div className="relative flex min-w-0 items-center">
              <Input
                id="phone-printer-width"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={500}
                value={widthInput}
                onChange={(event) => setWidthInput(event.currentTarget.value)}
                disabled={save.pending}
                className="min-h-11 w-full rounded-xl pr-10"
              />
              <span className="pointer-events-none absolute right-3 text-sm text-muted-foreground">
                mm
              </span>
            </div>
          </PhoneField>

          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((preset) => (
              <Button
                key={preset}
                type="button"
                size="sm"
                variant={parsed === preset ? "default" : "outline"}
                aria-pressed={parsed === preset}
                className="min-h-11 rounded-full"
                onClick={() => setWidthInput(String(preset))}
              >
                {preset} mm
              </Button>
            ))}
          </div>

          {!valid ? (
            <p className="text-sm text-destructive">Lebar harus antara 1 dan 500 mm.</p>
          ) : dirty ? (
            <p
              role="status"
              className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-amber-500" />
              Belum disimpan · lebar {parsed} mm
            </p>
          ) : (
            <p
              role="status"
              className="flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400"
            >
              <Check aria-hidden="true" className="size-4" />
              Lebar {parsed} mm tersimpan
            </p>
          )}

          <TextError>{save.error?.message ?? null}</TextError>
        </form>
      </PhoneCard>

        <p className="px-1 text-xs text-muted-foreground">
          Tes cetak memakai pengaturan yang tersimpan.
        </p>
      </div>

      <div className="sticky bottom-0 z-10 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col gap-2">
          <TextError>{test.error}</TextError>
          {test.success === null ? null : (
            <p role="status" className="text-sm text-muted-foreground">
              {test.success}
            </p>
          )}
          {dirty ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1"
                disabled={save.pending}
                onClick={() => setWidthInput(String(printer.width))}
              >
                Batal
              </Button>
              <Button
                type="submit"
                form="phone-printer-width-form"
                className="min-h-11 flex-1"
                disabled={!valid || save.pending}
              >
                Simpan <Spinner when={save.pending} />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={test.loading}
              onClick={() => void test.handleClick()}
            >
              Tes Cetak <Spinner when={test.loading} />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function PrinterPicker({
  printer,
  printers,
}: {
  printer: Printer;
  printers: string[];
}) {
  const fallback = printers.includes(printer.name)
    ? printer.name
    : (printers[0] ?? printer.name);
  const { error, handleChange, loading, name } = useChangePrinterName(printer, fallback);
  const options = useMemo(() => {
    const list = [...printers];
    if (!list.includes(name)) list.unshift(name);
    return list;
  }, [printers, name]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <select
          aria-label="Printer terpilih"
          value={name}
          onChange={(event) => void handleChange(event.currentTarget.value)}
          disabled={loading}
          className="min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <Spinner when={loading} />
      </div>
      <TextError>{error}</TextError>
    </div>
  );
}

function fallbackPrinters(printer: Printer): string[] {
  const candidates = [
    printer.name.trim(),
    "Thermal 58 mm",
    "Thermal 80 mm",
    "Cetak default sistem",
  ].filter((name) => name !== "");
  return [...new Set(candidates)];
}

function PrinterLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat pengaturan printer"
      className="flex flex-col gap-4 px-4 py-4"
    >
      <div className="rounded-2xl border bg-card p-4 shadow-sm">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="mt-2 h-3 w-48" />
        <Skeleton className="mt-3 h-11 w-full rounded-xl" />
      </div>
      <div className="rounded-2xl border bg-card p-4 shadow-sm">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="mt-2 h-3 w-44" />
        <Skeleton className="mt-3 h-11 w-full rounded-xl" />
        <div className="mt-3 flex gap-2">
          <Skeleton className="h-11 w-20 rounded-full" />
          <Skeleton className="h-11 w-20 rounded-full" />
        </div>
      </div>
    </div>
  );
}
