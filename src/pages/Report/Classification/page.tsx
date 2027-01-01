import { useMemo } from "react";
import { useDelayedFlag } from "~/components/Loader";
import { useSelected } from "~/hooks/use-selected";
import { useTime } from "~/hooks/use-time";
import { hourOf } from "~/lib/date";
import { cn } from "~/lib/utils";
import { rangeOf } from "~/services/report/period";
import { classificationSources, pageData } from "./data";
import { useHour } from "./use-hour";
import { Header } from "./z-Header";
import { PaneSkeleton } from "../z-Loading";
import { Prompt } from "./z-Prompt";
import { Rail } from "./z-Rail";
import { ReportErrorFallback } from "../z-Error";
import { Wizard } from "./z-Detail";

/**
 * The classification screen: one day, its records on the left, the selected
 * record on the right.
 *
 * This used to be a face of `/report`, which meant the report opened on a record
 * list and carried "Klasifikasi otomatis" and "Kategori" buttons that have nothing
 * to do with reading a report. It is its own route now (`/report/classification`):
 * classification is the once-a-day work on a single day; `/report` is the
 * period report. The two only meet through links.
 */
const GRID = "grid gap-2 h-full overflow-hidden grid-cols-[300px_1px_1fr]";

export default function Page() {
  const [{ time }] = useTime();
  const { start, end } = useMemo(() => rangeOf("day", time), [time]);
  const sources = useMemo(() => classificationSources({ start, end }), [start, end]);

  return (
    <pageData.Provider sources={sources} deps={[start, end]}>
      <Screen time={time} />
    </pageData.Provider>
  );
}

function Screen({ time }: { time: number }) {
  const [selected] = useSelected();
  const [hour] = useHour();
  const busy = useDelayedFlag(pageData.useStatus("day") === "refreshing");

  return (
    <main className="flex flex-col gap-2 p-0.5 flex-1 overflow-hidden h-[calc(100vh-48px)]">
      <Header time={time} />
      <div className="flex-1 min-h-0">
        <div aria-busy={busy} className={cn(GRID, busy && "opacity-50 pointer-events-none")}>
          <div className="h-full overflow-hidden">
            <Rail hour={hour} />
          </div>
          <div className="border-l h-full" />
          <div className="h-full overflow-hidden">
            <Pane selected={selected} time={time} hour={hour} />
          </div>
        </div>
      </div>
    </main>
  );
}

function Pane({
  selected,
  time,
  hour,
}: {
  selected: string | null;
  time: number;
  hour: number | null;
}) {
  return (
    <pageData.Gate
      keys={["day", "categories"]}
      pulse={<PaneSkeleton />}
      error={(error) => <ReportErrorFallback error={error} />}
    >
      {({ day, categories }) => {
        const records =
          hour === null
            ? day.records
            : day.records.filter((record) => hourOf(record.date) === hour);
        return day.started && selected !== null ? (
          <Wizard records={records} recordId={selected} categories={categories} />
        ) : (
          <Prompt day={day} time={time} hour={hour} />
        );
      }}
    </pageData.Gate>
  );
}

