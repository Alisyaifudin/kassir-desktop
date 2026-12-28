import { useEffect, useReducer, useState } from "react";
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
import { useActivityTable } from "./use-activity-table";
import { clampPageIndex, DEFAULT_DESKTOP_PAGE_SIZE, pageRangeOf } from "./util-table";
import { ArchiveDialog } from "./z-ArchiveDialog";
import { ArchivePanel } from "./z-ArchivePanel";
import { ActivityTable } from "./z-ActivityTable";
import { FilterBar } from "./z-FilterBar";

const item = navItemOf("/setting/activity");

export default function Page() {
  const [filter, setFilter] = useState<ActivityFilterState>(DEFAULT_FILTER_STATE);
  const [searchInput, setSearchInput] = useState("");
  const [dialog, dispatch] = useReducer(archiveDialogReducer, Date.now(), initialArchiveDialog);
  const [pageSize, setPageSize] = useState(DEFAULT_DESKTOP_PAGE_SIZE);

  const pushSearch = useDebouncedCallback((value: string) => {
    setFilter((current) => ({ ...current, search: value }));
  }, SEARCH_DELAY);

  const now = Date.now();
  const activityFilter = toActivityFilter(filter, now);
  const filterKey = JSON.stringify(activityFilter);
  const [paging, setPaging] = useState<{ filterKey: string; pageIndex: number }>({
    filterKey,
    pageIndex: 0,
  });
  // A new filter opens on page one immediately — the old page index belonged to
  // the previous answer and must not be sent with the new filter.
  const requestedPage = paging.filterKey === filterKey ? paging.pageIndex : 0;

  const cashiers = useActivityCashiers();
  const table = useActivityTable(activityFilter, requestedPage, pageSize);
  const currentPage = clampPageIndex(requestedPage, table.total, pageSize);
  const range = pageRangeOf(table.total, currentPage, pageSize);

  // An archive can shrink the list below the page the operator was on: follow
  // the clamp back to a page that still exists instead of re-querying emptily.
  useEffect(() => {
    if (currentPage !== requestedPage) setPaging({ filterKey, pageIndex: currentPage });
  }, [currentPage, requestedPage, filterKey]);
  const archives = useActivityArchives();
  const archiveAction = useArchiveAction();

  function setPageIndex(index: number) {
    setPaging({ filterKey, pageIndex: index });
  }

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
    setPaging({ filterKey, pageIndex: 0 });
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
        firstShown={range.from}
        lastShown={range.to}
        total={table.total}
        loading={table.initialLoading}
        refetching={table.refetching}
      />

      <Panel title="Riwayat Aktivitas" bodyClassName="p-0 gap-0">
        <ActivityTable
          feed={table}
          now={now}
          filtered={isFilterActive(filter)}
          pageIndex={currentPage}
          pageSize={pageSize}
          onPageIndexChange={setPageIndex}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPageIndex(0);
          }}
        />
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
