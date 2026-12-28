import { useReducer, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { useDebouncedCallback } from "use-debounce";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { ACTIVITY_GROUPS } from "~/services/activity/actions";
import { SEARCH_DELAY } from "~/lib/constants";
import { log } from "~/lib/log";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { navItemOf } from "../util-nav";
import {
  archiveDialogReducer,
  initialArchiveDialog,
  resolveArchiveCutoff,
} from "../Activity/util-archive";
import {
  DATE_PRESETS,
  DEFAULT_FILTER_STATE,
  isFilterActive,
  toActivityFilter,
  type ActivityFilterState,
  type DatePreset,
} from "../Activity/util-filter";
import { useActivityArchives, useArchiveAction } from "../Activity/use-activity-archives";
import { useActivityCashiers } from "../Activity/use-activity-cashiers";
import { useActivityFeed } from "../Activity/use-activity-feed";
import { ArchiveDialog } from "../Activity/z-ArchiveDialog";
import { ArchivePanel } from "../Activity/z-ArchivePanel";
import { Feed } from "../Activity/z-Feed";
import { MultiSelect } from "../Activity/z-MultiSelect";
import { PhoneCard } from "./PhoneControls";

const item = navItemOf("/setting/activity");
const SYSTEM_TOKEN = "__system__";

export function PhoneActivityPage() {
  const [filter, setFilter] = useState<ActivityFilterState>(DEFAULT_FILTER_STATE);
  const [searchInput, setSearchInput] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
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

  const actorOptions = [
    ...cashiers.map((cashier) => ({ value: cashier.id, label: cashier.name })),
    { value: SYSTEM_TOKEN, label: "Sistem / Sinkronisasi" },
  ];
  const selectedActors = filter.actors.map((actor) => (actor === null ? SYSTEM_TOKEN : actor));
  const groupOptions = ACTIVITY_GROUPS.map((group) => ({ value: group.id, label: group.label }));
  const activeFilter = isFilterActive(filter);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4 px-4 py-4 pb-6">
        <p className="text-sm text-muted-foreground">{item.description}</p>

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="phone-activity-search"
              type="search"
              aria-label="Cari aktivitas"
              value={searchInput}
              onChange={(event) => handleSearchInput(event.currentTarget.value)}
              placeholder="Cari nama, entitas, atau aksi…"
              className="min-h-11 rounded-xl pl-8"
            />
          </div>
          <Button
            type="button"
            variant={activeFilter ? "default" : "outline"}
            className="min-h-11 shrink-0"
            onClick={() => setFilterOpen(true)}
          >
            <SlidersHorizontal className="size-4" />
            Filter
          </Button>
        </div>

        <div
          role="group"
          aria-label="Preset rentang tanggal"
          className="flex flex-wrap gap-1.5"
        >
          {DATE_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant={filter.preset === preset.id ? "default" : "outline"}
              aria-pressed={filter.preset === preset.id}
              onClick={() => handlePreset(preset.id)}
            >
              {preset.label}
            </Button>
          ))}
          {filter.preset === "custom" ? (
            <span className="flex min-h-8 items-center rounded-md border px-2 text-xs text-muted-foreground">
              Rentang kustom
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span role="status" aria-live="polite">
            {feed.initialLoading
              ? "Memuat aktivitas…"
              : `Menampilkan ${feed.rows.length.toLocaleString("id-ID")} dari ${feed.total.toLocaleString("id-ID")}`}
          </span>
          {feed.refetching ? <span>Menyegarkan…</span> : null}
        </div>

        <PhoneCard title="Riwayat Aktivitas">
          <Feed feed={feed} now={now} filtered={activeFilter} />
        </PhoneCard>

        <ArchivePanel
          archives={archives}
          onOpenArchive={() => dispatch({ type: "open", now: Date.now() })}
        />
      </div>

      <PhoneSheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        title="Filter aktivitas"
        description="Saring linimasa berdasarkan pelaku, grup aksi, hasil, dan tanggal."
        footer={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              onClick={handleReset}
              disabled={!activeFilter && searchInput === ""}
            >
              Reset
            </Button>
            <Button
              type="button"
              className="min-h-11 flex-1"
              onClick={() => setFilterOpen(false)}
            >
              Selesai
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 pb-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="phone-activity-actor" className="text-sm font-medium">
              Pelaku
            </label>
            <MultiSelect
              id="phone-activity-actor"
              label="Pelaku"
              options={actorOptions}
              selected={selectedActors}
              onChange={(tokens) =>
                setFilter((current) => ({
                  ...current,
                  actors: tokens.map((token) => (token === SYSTEM_TOKEN ? null : token)),
                }))
              }
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="phone-activity-group" className="text-sm font-medium">
              Grup aksi
            </label>
            <MultiSelect
              id="phone-activity-group"
              label="Grup aksi"
              options={groupOptions}
              selected={filter.groups}
              onChange={(groups) =>
                setFilter((current) => ({
                  ...current,
                  groups: groups as ActivityFilterState["groups"],
                }))
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="phone-activity-outcome" className="text-sm font-medium">
                Hasil
              </label>
              <Select
                value={filter.outcome}
                onValueChange={(value) =>
                  setFilter((current) => ({
                    ...current,
                    outcome: value as ActivityFilterState["outcome"],
                  }))
                }
              >
                <SelectTrigger id="phone-activity-outcome" className="min-h-11 w-full rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua</SelectItem>
                  <SelectItem value="ok">Berhasil</SelectItem>
                  <SelectItem value="failed">Gagal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="phone-activity-source" className="text-sm font-medium">
                Sumber
              </label>
              <Select
                value={filter.source}
                onValueChange={(value) =>
                  setFilter((current) => ({
                    ...current,
                    source: value as ActivityFilterState["source"],
                  }))
                }
              >
                <SelectTrigger id="phone-activity-source" className="min-h-11 w-full rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua</SelectItem>
                  <SelectItem value="ui">Aplikasi</SelectItem>
                  <SelectItem value="system">Sistem</SelectItem>
                  <SelectItem value="sync">Sinkronisasi</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="phone-activity-from" className="text-sm font-medium">
                Dari
              </label>
              <Input
                id="phone-activity-from"
                type="date"
                value={filter.fromDate}
                max={filter.toDate === "" ? undefined : filter.toDate}
                onChange={(event) =>
                  setFilter((current) => ({
                    ...current,
                    fromDate: event.currentTarget.value,
                    preset: "custom",
                  }))
                }
                className="min-h-11 w-full rounded-xl"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="phone-activity-to" className="text-sm font-medium">
                Sampai
              </label>
              <Input
                id="phone-activity-to"
                type="date"
                value={filter.toDate}
                min={filter.fromDate === "" ? undefined : filter.fromDate}
                onChange={(event) =>
                  setFilter((current) => ({
                    ...current,
                    toDate: event.currentTarget.value,
                    preset: "custom",
                  }))
                }
                className="min-h-11 w-full rounded-xl"
              />
            </div>
          </div>
        </div>
      </PhoneSheet>

      <ArchiveDialog
        state={dialog}
        dispatch={dispatch}
        onConfirm={() => void handleConfirmArchive()}
        now={now}
      />
    </div>
  );
}
