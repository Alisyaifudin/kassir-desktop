import { ProgressBar } from "~/components/ProgressBar";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import type { BackupProgress } from "~/lib/backup";
import { PhoneDateRange } from "~/phone/ui/PhoneDateRange";
import { useBackup } from "../Data/use-backup-data";
import { useProduct } from "../Data/use-product-download";
import { useRecord } from "../Data/use-record-download";
import { PhoneCard } from "./PhoneControls";
import { PhoneProductUpload, PhoneRecordUpload } from "./PhoneUploads";

const STAGE_LABEL: Record<BackupProgress["stage"], string> = {
  snapshot: "Menyalin database",
  verify: "Memeriksa database",
  hash: "Membuat ringkasan",
  compress: "Mengompres",
  finalize: "Menyimpan",
};

const EXPLANATION =
  "Database, pengaturan aplikasi, dan seluruh foto tersimpan di satu file .zip. Token sinkronisasi tidak ikut disimpan; setelah memulihkan cadangan, isi ulang token di Pengaturan → Sinkronisasi. Cadangan lama dari versi sebelumnya mungkin masih memuat token, jadi perlakukan file lama sebagai rahasia. Foto tidak dimampatkan lagi karena sudah kecil, jadi ukuran cadangan kurang lebih sebesar jumlah fotonya.";

export function PhoneDataPage() {
  const backup = useBackup();
  const product = useProduct();
  const record = useRecord();
  const caption = backup.progress === null ? "Menyiapkan" : STAGE_LABEL[backup.progress.stage];

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4 px-4 py-4">
        <p className="text-sm text-muted-foreground">Unduh dan unggah data aplikasi</p>

        <PhoneCard title="Cadangan">
          <p className="text-sm text-muted-foreground">
            Database, pengaturan aplikasi, dan seluruh foto dalam satu file .zip.
          </p>
          <details className="rounded-xl border bg-muted/20 px-3 py-1 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">
              Apa yang disimpan?
            </summary>
            <p className="pb-2 text-sm text-muted-foreground">{EXPLANATION}</p>
          </details>
          <p className="text-xs text-muted-foreground">
            Token sinkronisasi tidak ikut dipulihkan.
          </p>
          {backup.loading ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm">{caption}</p>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {backup.progress === null ? "\u00a0" : `${backup.progress.percent}%`}
                </p>
              </div>
              <ProgressBar percent={backup.progress?.percent ?? null} label="Kemajuan pencadangan" />
            </div>
          ) : null}
          <TextError>{backup.error}</TextError>
        </PhoneCard>

        <PhoneCard title="Unduh Data">
          <form onSubmit={product.handleSubmit} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Produk</h3>
              <Button
                type="submit"
                variant="outline"
                className="min-h-11 shrink-0"
                disabled={product.loading}
              >
                Unduh <Spinner when={product.loading} />
              </Button>
            </div>
            <TextError>{product.error}</TextError>
          </form>

          <div className="flex flex-col gap-2 border-t pt-3">
            <h3 className="text-sm font-medium">Riwayat</h3>
            <form onSubmit={record.handleSubmit} className="flex flex-col gap-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-muted-foreground">Rentang tanggal</span>
                <PhoneDateRange range={record.range} setRange={record.setRange} />
              </div>
              <Button
                type="submit"
                variant="outline"
                className="min-h-11 w-full"
                disabled={record.loading}
              >
                Unduh <Spinner when={record.loading} />
              </Button>
              <TextError>{record.error}</TextError>
            </form>
          </div>
        </PhoneCard>

        <PhoneCard title="Unggah Data">
          <div className="flex flex-col gap-4">
            <PhoneProductUpload />
            <div className="border-t pt-4">
              <PhoneRecordUpload />
            </div>
          </div>
        </PhoneCard>
      </div>

      <div className="sticky bottom-0 z-10 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Button
          type="button"
          className="min-h-11 w-full"
          disabled={backup.loading}
          onClick={() => void backup.handleBackup()}
        >
          {backup.loading ? "Mencadangkan…" : "Simpan Cadangan"}
        </Button>
      </div>
    </div>
  );
}
