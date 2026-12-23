import { useState, type ReactNode } from "react";
import { Effect, Either } from "effect";
import { toast } from "sonner";
import { ProgressBar } from "~/components/ProgressBar";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { log } from "~/lib/log";
import {
  imageOptimizeCancel,
  imageOptimizeVerify,
  type ImageOptPlan,
  type ImageOptProgress,
  type ImageOptSummary,
  type ImageOptVerify,
} from "~/lib/image-opt";
import { imageOptimizeRun } from "~/lib/image-opt";
import { optimizeChangedGroups, verifyChangedGroups } from "~/lib/image-opt-sync";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { service } from "~/services";
import { formatSize } from "../Data/util-file";
import { pageData, planSource } from "../Image/data";
import { STAGE_LABEL } from "../Image/util-stage";
import { PhoneCard } from "./PhoneControls";

const EXPLANATION =
  "Gambar yang berkasnya tidak ada di perangkat ini dilewati, bukan dianggap rusak. Foto yang tersimpan di riwayat penjualan tidak diubah. Kandidat konversi baru benar-benar menjadi WebP bila hasilnya lebih kecil — apakah begitu hanya ketahuan saat gambarnya sudah dikodekan, jadi satu kandidat bisa selesai sebagai penggantian nama saja. Berkas tak terpakai adalah gambar yang tidak dirujuk baris mana pun — sisa dari penyimpanan yang gagal — dan baru dihapus setelah menganggur lebih dari 15 menit, supaya gambar yang sedang disimpan tidak ikut terhapus.";

export function PhoneImagePage() {
  return (
    <pageData.Provider sources={{ plan: planSource }}>
      <ImageScreen />
    </pageData.Provider>
  );
}

function ImageScreen() {
  const frame = pageData.useFrame(["plan"]);
  const refresh = pageData.useRefresh();
  const unavailable = frame.error !== null;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4 px-4 py-4 pb-6">
        <p className="text-sm text-muted-foreground">Perkecil dan rapikan gambar tersimpan</p>

        {frame.error !== null ? (
          <PhoneErrorState
            className="mx-0 my-0"
            title="Gagal membaca daftar gambar"
            description="Periksa izin penyimpanan lalu coba lagi."
            detail={frame.error.message}
            onRetry={() => refresh("plan")}
          />
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <StatCard
            label="Ukuran sekarang"
            unavailable={unavailable}
            pulse={<Skeleton className="h-5 w-16" />}
            value={(plan) => formatSize(plan.bytes)}
          />
          <StatCard
            label="Jumlah gambar"
            unavailable={unavailable}
            pulse={<Skeleton className="h-5 w-10" />}
            value={(plan) => plan.total.toLocaleString("id-ID")}
          />
          <StatCard
            label="Kandidat WebP"
            unavailable={unavailable}
            pulse={<Skeleton className="h-5 w-10" />}
            value={(plan) => plan.convert.toLocaleString("id-ID")}
          />
          <StatCard
            label="Berkas duplikat"
            unavailable={unavailable}
            pulse={<Skeleton className="h-5 w-16" />}
            value={(plan) =>
              plan.duplicates === 0
                ? "Tidak ada"
                : `${plan.duplicates.toLocaleString("id-ID")} · ${formatSize(plan.duplicateBytes)}`
            }
          />
          <StatCard
            label="Berkas tak terpakai"
            className="col-span-2"
            unavailable={unavailable}
            pulse={<Skeleton className="h-5 w-16" />}
            value={(plan) =>
              plan.orphans === 0 && plan.parts === 0
                ? "Tidak ada"
                : `${(plan.orphans + plan.parts).toLocaleString("id-ID")} · ${formatSize(
                    plan.orphanBytes + plan.partBytes,
                  )}`
            }
          />
        </div>

        <details className="rounded-2xl border bg-card px-3 py-1 text-sm shadow-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">
            Cara kerja
          </summary>
          <p className="pb-3 text-sm text-muted-foreground">{EXPLANATION}</p>
        </details>

        <p className="px-1 text-xs text-muted-foreground">Gambar asli tidak pernah diubah.</p>

        <PhoneOptimizeCard />
        <PhoneVerifyCard />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  pulse,
  unavailable,
  className,
}: {
  label: string;
  value: (plan: ImageOptPlan) => ReactNode;
  pulse: ReactNode;
  unavailable: boolean;
  className?: string;
}) {
  return (
    <div
      className={[
        "flex min-w-0 flex-col gap-1 rounded-2xl border bg-card p-3 shadow-sm",
        className ?? "",
      ].join(" ")}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-base font-semibold tabular-nums">
        <pageData.Gate
          keys={["plan"]}
          delay={0}
          pulse={pulse}
          error={<span className="text-muted-foreground">—</span>}
        >
          {({ plan }) => value(plan)}
        </pageData.Gate>
      </span>
      {unavailable ? <span className="text-xs text-muted-foreground">Belum tersedia</span> : null}
    </div>
  );
}

function PhoneOptimizeCard() {
  const [progress, setProgress] = useState<ImageOptProgress | null>(null);
  const [result, setResult] = useState<ImageOptSummary | null>(null);
  const run = pageData.useMutation(
    (onProgress: (progress: ImageOptProgress) => void) => imageOptimizeRun(onProgress),
    { refetch: ["plan"] },
  );

  async function handleRun() {
    setResult(null);
    setProgress(null);
    const outcome = await run.mutate(setProgress);
    setProgress(null);
    if (Either.isLeft(outcome)) {
      log.error(new Error(outcome.left.message));
      return;
    }
    setResult(outcome.right);
    const groups = optimizeChangedGroups(outcome.right);
    if (groups.length > 0) {
      await Effect.runPromise(service.sync.notify(groups)).catch((error: unknown) => {
        log.error(error instanceof Error ? error : new Error(String(error)));
      });
    }
    if (!outcome.right.cancelled) toast.success(sentenceOfOptimize(outcome.right));
  }

  function handleCancel() {
    void Effect.runPromise(imageOptimizeCancel()).catch((error: unknown) => {
      log.error(error instanceof Error ? error : new Error(String(error)));
    });
  }

  const caption = progress === null ? "Menyiapkan" : STAGE_LABEL[progress.stage];

  return (
    <PhoneCard title="Optimalkan">
      <p className="text-sm text-muted-foreground">
        Mengubah PNG dan JPEG menjadi WebP bila hasilnya lebih kecil, mengecilkan sisi terpanjang ke
        1600 px, lalu menggabungkan gambar yang isinya sama.
      </p>
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          className="min-h-11 w-full"
          onClick={() => void handleRun()}
          disabled={run.pending}
        >
          {run.pending ? "Mengoptimalkan…" : "Jalankan Optimasi"}
        </Button>
        {run.pending ? (
          <Button type="button" variant="ghost" className="min-h-11 w-full" onClick={handleCancel}>
            Batal
          </Button>
        ) : null}
      </div>
      {run.pending ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm">{caption}</p>
            <p className="text-sm tabular-nums text-muted-foreground">
              {progress === null
                ? "\u00a0"
                : progress.total === 0
                  ? "\u00a0"
                  : `${progress.done.toLocaleString("id-ID")}/${progress.total.toLocaleString("id-ID")} · ${progress.percent}%`}
            </p>
          </div>
          <ProgressBar percent={progress?.percent ?? null} label="Kemajuan optimasi gambar" />
          {progress === null || progress.bytesBefore === 0 ? null : (
            <p className="text-sm tabular-nums text-muted-foreground">
              {formatSize(progress.bytesBefore)} → {formatSize(progress.bytesAfter)}
            </p>
          )}
        </div>
      ) : null}
      <TextError>{run.error === null ? null : run.error.message}</TextError>
      {result === null ? null : (
        <p role="status" className="text-sm">
          {sentenceOfOptimize(result)}
        </p>
      )}
    </PhoneCard>
  );
}

function PhoneVerifyCard() {
  const [progress, setProgress] = useState<ImageOptProgress | null>(null);
  const [result, setResult] = useState<ImageOptVerify | null>(null);
  const verify = pageData.useMutation(
    (onProgress: (progress: ImageOptProgress) => void) => imageOptimizeVerify(onProgress),
    { refetch: ["plan"] },
  );

  async function handleVerify() {
    setResult(null);
    setProgress(null);
    const outcome = await verify.mutate(setProgress);
    setProgress(null);
    if (Either.isLeft(outcome)) {
      log.error(new Error(outcome.left.message));
      return;
    }
    setResult(outcome.right);
    const groups = verifyChangedGroups(outcome.right);
    if (groups.length > 0) {
      await Effect.runPromise(service.sync.notify(groups)).catch((error: unknown) => {
        log.error(error instanceof Error ? error : new Error(String(error)));
      });
    }
    if (!outcome.right.cancelled && outcome.right.repaired > 0) {
      toast.success(sentenceOfVerify(outcome.right));
    }
  }

  function handleCancel() {
    void Effect.runPromise(imageOptimizeCancel()).catch((error: unknown) => {
      log.error(error instanceof Error ? error : new Error(String(error)));
    });
  }

  return (
    <PhoneCard title="Periksa berkas">
      <p className="text-sm text-muted-foreground">
        Membaca ulang isi setiap gambar lalu membandingkannya dengan namanya. Pemeriksaan ini
        membaca seluruh katalog, jadi jalankan saat aplikasi tidak sedang sibuk.
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full"
        onClick={() => void handleVerify()}
        disabled={verify.pending}
      >
        {verify.pending ? "Memeriksa…" : "Periksa & Perbaiki"}
      </Button>
      {verify.pending ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm">{STAGE_LABEL.verify}</p>
            <p className="text-sm tabular-nums text-muted-foreground">
              {progress === null || progress.total === 0
                ? "\u00a0"
                : `${progress.done.toLocaleString("id-ID")}/${progress.total.toLocaleString("id-ID")} · ${progress.percent}%`}
            </p>
          </div>
          <ProgressBar percent={progress?.percent ?? null} label="Kemajuan pemeriksaan gambar" />
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 w-full"
            onClick={handleCancel}
          >
            Batal
          </Button>
        </div>
      ) : null}
      <TextError>{verify.error === null ? null : verify.error.message}</TextError>
      {result === null ? null : (
        <p role="status" className="text-sm">
          {sentenceOfVerify(result)}
        </p>
      )}
    </PhoneCard>
  );
}

function sentenceOfOptimize(summary: ImageOptSummary): string {
  if (summary.cancelled) {
    return `Optimasi dibatalkan. ${summary.converted.toLocaleString("id-ID")} gambar sempat dikonversi dan tetap tersimpan.`;
  }
  const swept = summary.orphansReclaimed + summary.partsReclaimed;
  const touched = summary.converted + summary.renamed;
  if (touched === 0 && summary.reclaimed === 0 && swept === 0) {
    return summary.missing === 0
      ? "Semua gambar sudah optimal, tidak ada yang perlu diubah."
      : `Semua gambar yang ada di perangkat ini sudah optimal. ${summary.missing.toLocaleString("id-ID")} gambar tidak ada berkasnya dan dilewati.`;
  }
  const parts = [
    touched === 0 ? null : `${summary.converted.toLocaleString("id-ID")} gambar dikonversi ke WebP`,
    summary.renamed === 0 ? null : `${summary.renamed.toLocaleString("id-ID")} diganti namanya`,
    summary.reclaimed === 0
      ? null
      : `${summary.reclaimed.toLocaleString("id-ID")} berkas lama dihapus`,
    swept === 0
      ? null
      : `${swept.toLocaleString("id-ID")} berkas tak terpakai dibuang (${formatSize(summary.orphanBytes + summary.partBytes)})`,
  ].filter((part) => part !== null);
  if (touched === 0) return `${parts.join(", ")}.`;
  const saved = summary.bytesBefore - summary.bytesAfter;
  const size =
    saved > 0
      ? `${formatSize(summary.bytesBefore)} → ${formatSize(summary.bytesAfter)} (hemat ${formatSize(saved)})`
      : `${formatSize(summary.bytesBefore)} → ${formatSize(summary.bytesAfter)}`;
  const failed =
    summary.failed === 0
      ? ""
      : ` ${summary.failed.toLocaleString("id-ID")} gambar gagal dan dibiarkan apa adanya.`;
  return `${parts.join(", ")}. ${size}.${failed}`;
}

function sentenceOfVerify(summary: ImageOptVerify): string {
  const checked = summary.checked.toLocaleString("id-ID");
  if (summary.cancelled) {
    return `Pemeriksaan dibatalkan setelah ${checked} gambar; ${summary.repaired.toLocaleString("id-ID")} sudah diperbaiki.`;
  }
  const exceptions = summary.corrupt + summary.skipped + summary.missing + summary.failed;
  const headline =
    summary.repaired === 0
      ? exceptions === 0
        ? `${checked} berkas diperiksa dan semuanya cocok dengan namanya.`
        : `${checked} berkas diperiksa.`
      : `${checked} berkas diperiksa, ${summary.repaired.toLocaleString("id-ID")} diperbaiki dan akan diunggah ulang.`;
  const parts = [
    headline,
    summary.corrupt === 0
      ? null
      : `${summary.corrupt.toLocaleString("id-ID")} berkas tidak terbaca sebagai gambar dan dibiarkan apa adanya.`,
    summary.skipped === 0
      ? null
      : `${summary.skipped.toLocaleString("id-ID")} belum bernama hash dan dilewati — jalankan Optimasi untuk itu.`,
    summary.missing === 0
      ? null
      : `${summary.missing.toLocaleString("id-ID")} berkasnya tidak ada di perangkat ini.`,
    summary.failed === 0
      ? null
      : `${summary.failed.toLocaleString("id-ID")} gagal dan dibiarkan apa adanya.`,
  ].filter((part) => part !== null);
  return parts.join(" ");
}
