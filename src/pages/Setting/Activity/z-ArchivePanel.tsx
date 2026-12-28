import { Archive, CircleAlert } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { formatActivityBytes, formatActivityDateTime } from "~/lib/activity";
import { formatDate } from "~/lib/date";
import type { ActivityArchiveRow } from "~/services/activity";
import { Panel } from "../z-Panel";
import type { ActivityArchivesResult } from "./use-activity-archives";

function rangeLabel(archive: ActivityArchiveRow): string {
  if (archive.fromAt !== null && archive.toAt !== null) {
    return `${formatDate(archive.fromAt, "long")} – ${formatDate(archive.toAt, "long")}`;
  }
  if (archive.toAt !== null) return `Sampai ${formatDate(archive.toAt, "long")}`;
  if (archive.fromAt !== null) return `Sejak ${formatDate(archive.fromAt, "long")}`;
  return "Rentang tidak diketahui";
}

export function ArchivePanel({
  archives,
  onOpenArchive,
}: {
  archives: ActivityArchivesResult;
  onOpenArchive: () => void;
}) {
  return (
    <Panel
      title="Arsip"
      action={
        <Button type="button" size="sm" variant="outline" onClick={onOpenArchive}>
          <Archive className="size-4" />
          Arsipkan…
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Aktivitas lama dipindahkan ke file .sqlite terpisah lalu dihapus dari aplikasi. File arsip
        tersimpan permanen di lokasi yang kamu pilih.
      </p>

      <div className="min-h-[112px]">
        {archives.loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : archives.error !== null ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <span className="flex min-w-0 items-center gap-2 break-words">
              <CircleAlert className="size-4 shrink-0" />
              {archives.error.message}
            </span>
            <Button type="button" size="sm" variant="outline" onClick={archives.refresh}>
              Coba lagi
            </Button>
          </div>
        ) : archives.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
            >
              <Archive className="size-4" />
            </span>
            <p className="text-base font-medium">Belum ada arsip</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Arsip yang kamu buat akan tercatat di sini.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {archives.rows.map((archive) => (
              <li
                key={archive.archiveId}
                className="flex flex-col gap-1.5 rounded-lg border p-3 text-sm"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">
                    {formatActivityDateTime(archive.archivedAt)}
                  </p>
                  <p className="text-muted-foreground">
                    {archive.rowCount.toLocaleString("id-ID")} baris
                    {archive.bytes === null
                      ? ""
                      : ` · ${formatActivityBytes(archive.bytes)}`}
                  </p>
                </div>
                <p className="text-muted-foreground">{rangeLabel(archive)}</p>
                <p
                  className="break-all font-mono text-xs text-muted-foreground select-all"
                  title={archive.path}
                >
                  {archive.path}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
