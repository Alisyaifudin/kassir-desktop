import { ChevronLeft, ChevronRight, Sparkles, Tags, X } from "lucide-react";
import { Calendar } from "~/components/Calendar";
import { useDelayedFlag } from "~/components/Loader";
import { Button } from "~/components/ui/button";
import { useTime } from "~/hooks/use-time";
import { Link } from "~/services/route/react";
import { labelOf, rangeOf } from "~/services/report/period";
import { pageData } from "./data";
import { useAutoClassify } from "./use-auto-classify";
import { useHour } from "./use-hour";

/**
 * The classification header: the day stepper, what is left to do, and the two
 * tools that belong to classifying — auto-classify and the category list.
 *
 * It deliberately has no period tabs: classification works a day at a time. The
 * period stepper lives on `/report`, where the report does.
 */
export function Header({ time }: { time: number }) {
  const [{ yesterday, tomorrow }, setTime] = useTime();
  const [hour, setHour] = useHour();
  const busy = useDelayedFlag(pageData.useStatus("day") === "refreshing");

  return (
    <fieldset
      disabled={busy}
      className="flex gap-2 items-center w-full justify-between bg-background/50 backdrop-blur-sm sticky top-0 z-10"
    >
      <div className="flex items-center gap-1.5">
        <div className="flex items-center bg-muted/30 gap-1 p-0.5 rounded-lg">
          <Button
            size="icon"
            variant="ghost"
            aria-label="Hari sebelumnya"
            title="Hari sebelumnya"
            onClick={() => setTime(yesterday)}
            className="rounded-md text-muted-foreground hover:text-foreground hover:bg-background transition-all"
          >
            <ChevronLeft className="size-5 [--icon-stroke:2.5]" />
          </Button>

          <Calendar time={time} setTime={(picked) => setTime(picked)} mode="day">
            {labelOfDay(time)}
          </Calendar>

          <Button
            size="icon"
            variant="ghost"
            aria-label="Hari berikutnya"
            title="Hari berikutnya"
            onClick={() => setTime(tomorrow)}
            className="rounded-md text-muted-foreground hover:text-foreground hover:bg-background transition-all"
          >
            <ChevronRight className="size-5 [--icon-stroke:2.5]" />
          </Button>
        </div>

        {hour === null ? null : (
          <div className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-50 px-2.5 h-10 text-sm text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
            <span className="font-semibold tabular-nums">
              Jam {hour.toString().padStart(2, "0")}:00–{hour === 23 ? "24" : (hour + 1).toString().padStart(2, "0")}:00
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Hapus filter jam"
              title="Hapus filter jam"
              onClick={() => setHour(null)}
              className="size-7 rounded-md hover:bg-sky-200/60 dark:hover:bg-sky-900/60"
            >
              <X className="size-4" />
            </Button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Counter />
        <AutoClassify time={time} />
        <Button variant="outline" className="h-10 gap-1.5 px-3" asChild>
          <Link to="/report/categories" behavior="push">
            <Tags className="size-4" />
            Kategori
          </Link>
        </Button>
      </div>
    </fieldset>
  );
}

function labelOfDay(time: number): string {
  return labelOf("day", rangeOf("day", time));
}

/**
 * Re-runs `Buat laporan`'s seed for this day: fills the goods lines that arrived
 * after the report was opened, without overwriting what the operator chose.
 */
function AutoClassify({ time }: { time: number }) {
  const { pending, run } = useAutoClassify(time);
  return (
    <Button
      variant="outline"
      className="h-10 gap-1.5 px-3"
      disabled={pending}
      title="Isi kategori bawaan untuk baris barang yang belum jelas pada hari ini"
      onClick={() => void run()}
    >
      <Sparkles className="size-4" />
      {pending ? "Mengklasifikasi…" : "Klasifikasi otomatis"}
    </Button>
  );
}

/**
 * What is left to do in the day.
 *
 * Rendered through its own gate so the header never blocks on a read. The same
 * three sentences as before: unclassified first, stale second, clear last.
 */
function Counter() {
  return (
    <pageData.Gate keys={["progress"]} pulse={null} delay={0} error={() => null}>
      {({ progress }) => (
        <div className="flex items-center gap-2 px-3 h-10 rounded-lg bg-muted/30">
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
