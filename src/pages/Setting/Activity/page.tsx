import { useReducer, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { toast } from "sonner";
import { SEARCH_DELAY } from "~/lib/constants";
import { log } from "~/lib/log";
import { Panel } from "../z-Panel";
import { PageHeader } from "../z-PageHeader";
import { navItemOf } from "../util-nav";
import {
  archiveDialogReducer,
  initialArchiveDialog,
  resolveArchiveCutoff,
} from "./util-archive";
import {
  DEFAULT_FILTER_STATE,
  isFilterActive,
  toActivityFilter,
  type ActivityFilterState,
  type DatePreset,
} from "./util-filter";
import { useActivityArchives, useArchiveAction } from "./use-activity-archives";
import { useActivityCashiers } from "./use-activity-cashiers";
import { useActivityFeed } from "./use-activity-feed";
import { ArchiveDialog } from "./z-ArchiveDialog";
import { ArchivePanel } from "./z-ArchivePanel";
import { Feed } from "./z-Feed";
import { FilterBar } from "./z-FilterBar";

const item = navItemOf("/setting/activity");

export default function Page() {
  const [filter, setFilter] = useState<ActivityFilterState>(DEFAULT_FILTER_STATE);
  const [searchInput, setSearchInput] = useState("");
  const [dialog, dispatch] = useReducer(archiveDialogReducer, Date.now(), initialArchiveDialog);

  const pushSearch = useDebouncedCallback((value: string) => {
    setFilter((current) => ({ ...current, search: value }));
  }, SEARCH_DELAY);

  const now = Date.now();
  const activityFilter = toActivityFilter(filter, now);
  const cashiers = useActivityCashiers();
  const feed = useActivityFeed(activityFilter);
  const archives = useActivityArchives();
  const archiveAction = useArchiveAction();

  function handleSearchInput(value: string) {
    setSearchInput(value);
    pushSearch(value);
  }

  function handlePreset(preset: DatePreset) {
    setFilter((current) => ({ ...current, preset, fromDate: "", toDate: "" }));
  }

  function handleReset() {
    pushSearch.cancel();
    setSearchInput("");
    setFilter(DEFAULT_FILTER_STATE);
  }

  async function handleConfirmArchive() {
    const cutoff = resolveArchiveCutoff(dialog.mode, dialog.date, Date.now());
    if (!cutoff.ok) {
      dispatch({ type: "submit-failed", message: cutoff.message });
      return;
    }
    dispatch({ type: "submit-start" });
    const outcome = await archiveAction.archive(cutoff.throughAt);
    if (!outcome.ok) {
      log.error(new Error(outcome.error.message));
      dispatch({ type: "submit-failed", message: outcome.error.message });
      return;
    }
    const result = outcome.result;
    if (result.type === "empty") {
      dispatch({ type: "submit-empty" });
      return;
    }
    if (result.type === "cancelled") {
      dispatch({ type: "submit-cancelled" });
      return;
    }
    dispatch({
      type: "submit-archived",
      count: result.archive.rowCount,
      path: result.archive.path,
    });
    toast.success(
      `${result.archive.rowCount.toLocaleString("id-ID")} aktivitas diarsipkan ke ${result.archive.path}`,
    );
    archives.refresh();
  }

  return (
    <div className="flex w-full flex-col gap-6 px-6 py-6">
      <PageHeader title={item.label} description={item.description} />

      <FilterBar
        state={filter}
        searchInput={searchInput}
        onSearchInput={handleSearchInput}
        onPatch={(patch) => setFilter((current) => ({ ...current, ...patch }))}
        onPreset={handlePreset}
        onReset={handleReset}
        cashiers={cashiers}
        shown={feed.rows.length}
        total={feed.total}
        loading={feed.initialLoading}
        refetching={feed.refetching}
      />

      <Panel title="Riwayat Aktivitas">
        <Feed feed={feed} now={now} filtered={isFilterActive(filter)} />
      </Panel>

      <ArchivePanel
        archives={archives}
        onOpenArchive={() => dispatch({ type: "open", now: Date.now() })}
      />

      <ArchiveDialog
        state={dialog}
        dispatch={dispatch}
        onConfirm={() => void handleConfirmArchive()}
        now={now}
      />
    </div>
  );
}
