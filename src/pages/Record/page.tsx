import { useEffect, useMemo, useState } from "react";
import { useDelayedFlag } from "~/components/Loader";
import { cn } from "~/lib/utils";
import { pageData, recordsSource } from "./data";
import { Header } from "./z-Header";
import { Records } from "./z-Record";
import { Detail } from "./z-Detail";
import { useSelected } from "~/hooks/use-selected";
import { useTime } from "~/hooks/use-time";
import { RecordsErrorFallback } from "./z-Error";
import { RecordsLoading } from "./z-Loading";
import { useViewMode } from "./use-view";
import { useHour } from "./Classification/use-hour";
import {
  attentionOf,
  classificationSources,
  pageData as classificationPageData,
} from "./Classification/data";
import { ClassifyToolbar } from "./Classification/z-Toolbar";
import { Wizard } from "./Classification/z-Detail";
import { Prompt } from "./Classification/z-Prompt";
import { PaneSkeleton } from "~/pages/Report/z-Loading";
import { ReportErrorFallback } from "~/pages/Report/z-Error";
import type { DayRecord } from "~/services/report";

const GRID =
  "grid gap-2 h-full overflow-hidden transition-opacity duration-200 grid-cols-[300px_1px_1fr]";

/**
 * The day's list and the selected record beside it. The right pane has two
 * modes — read-only detail and classification — toggled in the header while the
 * left list, day and selection stay shared.
 */
export default function Page() {
  const [day] = useTime();

  const sources = useMemo(() => ({ records: recordsSource(day.start, day.end) }), [
    day.start,
    day.end,
  ]);

  return (
    <pageData.Provider sources={sources} deps={[day.start, day.end]}>
      <Screen time={day.time} start={day.start} end={day.end} />
    </pageData.Provider>
  );
}

function Screen({
  time,
  start,
  end,
}: {
  time: number;
  start: number;
  end: number;
}) {
  const [selected] = useSelected();
  const { view } = useViewMode();
  const [hour] = useHour();
  const busy = useDelayedFlag(pageData.useStatus("records") === "refreshing");
  const [visibleIds, setVisibleIds] = useState<string[] | null>(null);
  const classify = view === "classify";

  useEffect(() => {
    setVisibleIds(null);
  }, [start, classify]);

  return (
    <main className="flex flex-col gap-2 p-0.5 flex-1 overflow-hidden h-[calc(100vh-48px)]">
      <Header busy={busy} />
      <div className="flex-1 min-h-0">
        {classify ? (
          <ClassifyLayout
            time={time}
            start={start}
            end={end}
            selected={selected}
            hour={hour}
            busy={busy}
            visibleIds={visibleIds}
            setVisibleIds={setVisibleIds}
          />
        ) : (
          <div
            aria-busy={busy}
            className={cn(GRID, busy && "opacity-50 pointer-events-none")}
          >
            <div className="h-full overflow-hidden">
              <pageData.Gate
                keys={["records"]}
                pulse={<RecordsLoading />}
                error={(error) => <RecordsErrorFallback error={error} />}
              >
                {({ records }) => (
                  <Records records={records.records} lineNames={records.lineNames} />
                )}
              </pageData.Gate>
            </div>
            <div className="border-l h-full" />
            <div className="h-full overflow-hidden">
              {selected === null ? null : <Detail recordId={selected} />}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function ClassifyLayout({
  time,
  start,
  end,
  selected,
  hour,
  busy,
  visibleIds,
  setVisibleIds,
}: {
  time: number;
  start: number;
  end: number;
  selected: string | null;
  hour: number | null;
  busy: boolean;
  visibleIds: string[] | null;
  setVisibleIds: (ids: string[]) => void;
}) {
  const sources = useMemo(() => classificationSources({ start, end }), [start, end]);
  return (
    <classificationPageData.Provider sources={sources} deps={[start, end]}>
      <div
        aria-busy={busy}
        className={cn(GRID, busy && "opacity-50 pointer-events-none")}
      >
        <div className="h-full overflow-hidden">
          <ClassifyRecords hour={hour} onVisibleIds={setVisibleIds} />
        </div>
        <div className="border-l h-full" />
        <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
          <ClassifyToolbar time={time} />
          <div className="min-h-0 flex-1 overflow-hidden">
            <ClassifyPane selected={selected} time={time} hour={hour} visibleIds={visibleIds} />
          </div>
        </div>
      </div>
    </classificationPageData.Provider>
  );
}

function ClassifyRecords({
  hour,
  onVisibleIds,
}: {
  hour: number | null;
  onVisibleIds: (ids: string[]) => void;
}) {
  const dayRes = classificationPageData.use("day");
  const attention = useMemo(
    () => (dayRes.type === "success" ? attentionOf(dayRes.data.records) : undefined),
    [dayRes],
  );
  return (
    <pageData.Gate
      keys={["records"]}
      pulse={<RecordsLoading />}
      error={(error) => <RecordsErrorFallback error={error} />}
    >
      {({ records }) => (
        <Records
          records={records.records}
          lineNames={records.lineNames}
          attention={attention}
          hour={hour}
          onVisibleIds={onVisibleIds}
        />
      )}
    </pageData.Gate>
  );
}

function ClassifyPane({
  selected,
  time,
  hour,
  visibleIds,
}: {
  selected: string | null;
  time: number;
  hour: number | null;
  visibleIds: string[] | null;
}) {
  return (
    <classificationPageData.Gate
      keys={["day", "categories"]}
      pulse={<PaneSkeleton />}
      error={(error) => <ReportErrorFallback error={error} />}
    >
      {({ day, categories }) => {
        const byId = new Map(day.records.map((record) => [record.id, record] as const));
        const records =
          visibleIds === null
            ? day.records
            : visibleIds
                .map((id) => byId.get(id))
                .filter((record): record is DayRecord => record !== undefined);
        return day.started && selected !== null ? (
          <Wizard records={records} recordId={selected} categories={categories} />
        ) : (
          <Prompt day={day} time={time} hour={hour} />
        );
      }}
    </classificationPageData.Gate>
  );
}
