import { useMemo } from "react";
import { useDelayedFlag } from "~/components/Loader";
import { useTime } from "~/hooks/use-time";
import { cn } from "~/lib/utils";
import { rangeOf } from "~/services/report/period";
import { pageData, reportSources } from "./data";
import { usePeriod } from "./use-period";
import { useView } from "./use-view";
import { Header } from "./z-Header";
import { Viewer } from "./z-Viewer";
import { SankeyView } from "./Sankey/z-SankeyView";
import { DebtInfo } from "./z-DebtInfo";

/**
 * The report screen: a period, a header that steps it, and the report itself.
 *
 * ```text
 * Sankey | Dokumen
 * ```
 *
 * Classification is no longer a face of this screen. `/report` never lists a
 * day's records, never auto-classifies, and never exposes category management;
 * those live at `/records?view=classify`. Opening a report now reads a period
 * and nothing narrower.
 */
export default function Page() {
  const [{ time }] = useTime();
  const [period] = usePeriod();
  const [view] = useView();

  const range = useMemo(() => rangeOf(period, time), [period, time]);
  const { start, end } = range;
  const sources = useMemo(() => reportSources({ start, end }, period), [start, end, period]);

  return (
    // `deps` carries the range and kind: moving from a day to a week changes the
    // grain of the flow buckets as well as the figures.
    <pageData.Provider sources={sources} deps={[start, end, period]}>
      <Screen view={view} />
    </pageData.Provider>
  );
}

function Screen({ view }: { view: "sankey" | "dokumen" }) {
  const busy = useDelayedFlag(pageData.useStatus("report") === "refreshing");

  return (
    <main className="flex flex-col gap-2 p-0.5 flex-1 overflow-hidden h-[calc(100vh-48px)]">
      <Header />
      <DebtInfo />
      <div aria-busy={busy} className={cn("flex-1 min-h-0", busy && "opacity-50 pointer-events-none")}>
        {view === "sankey" ? <SankeyView /> : <Viewer />}
      </div>
    </main>
  );
}
