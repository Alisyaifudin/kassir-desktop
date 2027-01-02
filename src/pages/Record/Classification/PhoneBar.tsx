import { Sparkles, Tags, X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Link } from "~/services/route/react";
import { pageData } from "./data";
import { useAutoClassify } from "./use-auto-classify";
import { useHour } from "./use-hour";

/** Classification controls for phone: progress, hour chip, auto/start, categories. */
export function PhoneClassifyBar({ time }: { time: number }) {
  const [hour, setHour] = useHour();
  const { pending, run } = useAutoClassify(time);
  const dayRes = pageData.use("day");
  const started = dayRes.type === "success" ? dayRes.data.started : true;

  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-border bg-background px-2 py-2">
      {hour === null ? null : (
        <div className="flex items-center justify-between gap-2 rounded-none border border-sky-500/40 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
          <span className="font-semibold tabular-nums">
            Filter jam {hour.toString().padStart(2, "0")}:00–{hour === 23 ? "24" : (hour + 1).toString().padStart(2, "0")}:00
          </span>
          <Button
            type="button"
            variant="ghost"
            className="h-8 gap-1 px-2 text-xs"
            onClick={() => setHour(null)}
          >
            <X className="size-3.5" />
            Hapus
          </Button>
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Counter />
        </div>
        <Button variant="outline" className="min-h-11 shrink-0 gap-1.5 px-3" asChild>
          <Link to="/report/categories" behavior="push">
            <Tags className="size-4" />
            Kategori
          </Link>
        </Button>
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full gap-1.5"
        disabled={pending}
        onClick={() => void run()}
      >
        <Sparkles className="size-4" />
        {pending ? "Mengklasifikasi…" : "Klasifikasi otomatis"}
      </Button>
      {started ? null : (
        <Button
          type="button"
          className="min-h-11 w-full gap-1.5"
          disabled={pending}
          onClick={() => void run()}
        >
          {pending ? "Menyiapkan…" : "Buat laporan"}
        </Button>
      )}
    </div>
  );
}

function Counter() {
  return (
    <pageData.Gate keys={["progress"]} pulse={null} delay={0} error={() => null}>
      {({ progress }) => (
        <div className="rounded-none bg-muted/40 px-3 py-2 text-xs">
          {progress.unclassified > 0 ? (
            <p className="tabular-nums text-muted-foreground">
              <span className="font-semibold text-foreground">{progress.unclassified}</span> dari{" "}
              {progress.lines} baris belum jelas
            </p>
          ) : progress.stale > 0 ? (
            <p className="tabular-nums text-amber-700 dark:text-amber-300">
              <span className="font-semibold">{progress.stale}</span> baris berubah setelah
              diklasifikasi
            </p>
          ) : (
            <p className="text-muted-foreground">Semua baris sudah jelas</p>
          )}
        </div>
      )}
    </pageData.Gate>
  );
}
