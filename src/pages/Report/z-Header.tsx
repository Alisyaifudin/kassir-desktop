import { ChevronLeft, ChevronRight, ListChecks } from "lucide-react";
import { Calendar } from "~/components/Calendar";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useTime } from "~/hooks/use-time";
import { Link } from "~/services/route/react";
import {
  labelOf,
  PERIOD_KINDS,
  rangeOf,
  step,
  type PeriodKind,
} from "~/services/report/period";
import { usePeriod } from "./use-period";
import { useView, type ReportView } from "./use-view";

const TAB_LABEL: Record<PeriodKind, string> = {
  day: "Hari",
  week: "Minggu",
  month: "Bulan",
  quarter: "Kuartal",
  year: "Tahun",
};

const PERIOD_ARIA: Record<PeriodKind, string> = {
  day: "Hari",
  week: "Minggu",
  month: "Bulan",
  quarter: "Kuartal",
  year: "Tahun",
};

const VIEW_LABEL: Record<ReportView, string> = {
  sankey: "Sankey",
  dokumen: "Dokumen",
};

/**
 * The report header: period tabs, the period-following stepper, and the two
 * report faces.
 *
 * No classification controls live here any more — no auto-classify, no category
 * button, no day rail. Those belong to `/report/classification`, which the link
 * on the right opens as its own screen.
 */
export function Header() {
  const [{ time, yesterday, tomorrow }, setTime] = useTime();
  const [period, setPeriod] = usePeriod();
  const [view, setView] = useView();

  const label = labelOf(period, rangeOf(period, time));
  const previous = step(period, time, -1);
  const next = step(period, time, 1);

  return (
    <header className="flex w-full items-center justify-between gap-2 bg-background/50 backdrop-blur-sm sticky top-0 z-10">
      <div className="flex items-center gap-2">
        <PeriodTabs period={period} setPeriod={setPeriod} />
      </div>

      <div className="flex items-center bg-muted/30 gap-1 p-0.5 rounded-lg">
        <Button
          size="icon"
          variant="ghost"
          aria-label={`${PERIOD_ARIA[period]} sebelumnya`}
          title={`${PERIOD_ARIA[period]} sebelumnya`}
          onClick={() => setTime(period === "day" ? yesterday : previous)}
          className="rounded-md text-muted-foreground hover:text-foreground hover:bg-background transition-all"
        >
          <ChevronLeft className="size-5 [--icon-stroke:2.5]" />
        </Button>

        <Calendar
          time={time}
          setTime={(picked) => setTime(picked)}
          mode={period === "year" ? "year" : period === "day" ? "day" : "month"}
        >
          {label}
        </Calendar>

        <Button
          size="icon"
          variant="ghost"
          aria-label={`${PERIOD_ARIA[period]} berikutnya`}
          title={`${PERIOD_ARIA[period]} berikutnya`}
          onClick={() => setTime(period === "day" ? tomorrow : next)}
          className="rounded-md text-muted-foreground hover:text-foreground hover:bg-background transition-all"
        >
          <ChevronRight className="size-5 [--icon-stroke:2.5]" />
        </Button>
      </div>

      <div className="flex items-center gap-1.5">
        <ViewTabs view={view} setView={setView} />
        <Button variant="outline" className="h-10 gap-1.5 px-3" asChild>
          <Link to={`/report/classification?time=${time}`} behavior="push">
            <ListChecks className="size-4" />
            Klasifikasi
          </Link>
        </Button>
      </div>
    </header>
  );
}

function PeriodTabs({
  period,
  setPeriod,
}: {
  period: PeriodKind;
  setPeriod: (kind: PeriodKind) => void;
}) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg bg-muted/50 p-0.5">
      {PERIOD_KINDS.map((kind) => (
        <Button
          key={kind}
          variant="ghost"
          className={cn(
            "h-10 rounded-md px-2.5 text-sm font-semibold transition-all",
            period === kind
              ? "bg-background text-primary shadow-sm hover:bg-background"
              : "text-muted-foreground hover:bg-transparent hover:text-foreground",
          )}
          onClick={() => setPeriod(kind)}
        >
          {TAB_LABEL[kind]}
        </Button>
      ))}
    </div>
  );
}

function ViewTabs({
  view,
  setView,
}: {
  view: ReportView;
  setView: (view: ReportView) => void;
}) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-border/50 bg-muted/50 p-0.5">
      {(["sankey", "dokumen"] as const).map((face) => (
        <Button
          key={face}
          variant="ghost"
          aria-pressed={view === face}
          className={cn(
            "h-10 rounded-md px-3 text-sm font-bold transition-all",
            view === face
              ? "bg-background text-primary shadow-sm hover:bg-background"
              : "text-muted-foreground hover:bg-transparent hover:text-foreground",
          )}
          onClick={() => setView(face)}
        >
          {VIEW_LABEL[face]}
        </Button>
      ))}
    </div>
  );
}
