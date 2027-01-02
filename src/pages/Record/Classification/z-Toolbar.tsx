import { Sparkles, Tags, X } from "lucide-react";
import { useDelayedFlag } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { formatDate } from "~/lib/date";
import { Link } from "~/services/route/react";
import { pageData } from "./data";
import { useAutoClassify } from "./use-auto-classify";
import { useHour } from "./use-hour";

/**
 * Classification-specific controls for the right pane. The day stepper stays in
 * the shared Record header; this bar carries what belongs only to classifying:
 * progress, hour filter from a report drill, auto-classify and category admin.
 */
export function ClassifyToolbar({ time }: { time: number }) {
  const [hour, setHour] = useHour();
  const busy = useDelayedFlag(pageData.useStatus("progress") === "refreshing");

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-1 pb-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Counter />
        {hour === null ? null : (
          <div className="flex h-8 items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-50 px-2 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
            <span className="font-semibold tabular-nums">
              Jam {hour.toString().padStart(2, "0")}:00–{hour === 23 ? "24" : (hour + 1).toString().padStart(2, "0")}:00
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Hapus filter jam"
              title="Hapus filter jam"
              onClick={() => setHour(null)}
              className="size-6 rounded-md hover:bg-sky-200/60 dark:hover:bg-sky-900/60"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <AutoClassify time={time} />
        <Button variant="outline" className="h-8 gap-1.5 px-2.5" asChild>
          <Link to="/report/categories" behavior="push">
            <Tags className="size-4" />
            Kategori
          </Link>
        </Button>
      </div>
      {busy ? <span className="sr-only">Memuat klasifikasi</span> : null}
    </div>
  );
}

function Counter() {
  return (
    <pageData.Gate keys={["progress"]} pulse={null} delay={0} error={() => null}>
      {({ progress }) => (
        <div className="flex h-8 items-center gap-2 rounded-lg bg-muted/40 px-2.5">
          {progress.unclassified > 0 ? (
            <p className="text-sm tabular-nums text-muted-foreground">
              <span className="font-semibold text-foreground">{progress.unclassified}</span> dari{" "}
              {progress.lines} baris belum jelas
            </p>
          ) : progress.stale > 0 ? (
            <p className="text-sm tabular-nums text-amber-600 dark:text-amber-400">
              <span className="font-semibold">{progress.stale}</span> baris berubah setelah
              diklasifikasi
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Semua baris sudah jelas</p>
          )}
        </div>
      )}
    </pageData.Gate>
  );
}

function AutoClassify({ time }: { time: number }) {
  const { pending, run } = useAutoClassify(time);
  return (
    <Button
      variant="outline"
      className="h-8 gap-1.5 px-2.5"
      disabled={pending}
      title={`Isi kategori bawaan untuk baris barang yang belum jelas pada ${formatDate(time, "long")}`}
      onClick={() => void run()}
    >
      <Sparkles className="size-4" />
      {pending ? "Mengklasifikasi…" : "Klasifikasi otomatis"}
    </Button>
  );
}

