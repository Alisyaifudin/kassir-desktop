import { RotateCcw, Search } from "lucide-react";
import { Spinner } from "~/components/Spinner";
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
import type { Cashier } from "~/services/cashier";
import {
  DATE_PRESETS,
  isFilterActive,
  type ActivityFilterState,
  type DatePreset,
} from "./util-filter";
import { MultiSelect, type MultiSelectOption } from "./z-MultiSelect";

const SYSTEM_TOKEN = "__system__";

export function FilterBar({
  state,
  searchInput,
  onSearchInput,
  onPatch,
  onPreset,
  onReset,
  cashiers,
  firstShown,
  lastShown,
  total,
  loading,
  refetching,
}: {
  state: ActivityFilterState;
  searchInput: string;
  onSearchInput: (value: string) => void;
  onPatch: (patch: Partial<ActivityFilterState>) => void;
  onPreset: (preset: DatePreset) => void;
  onReset: () => void;
  cashiers: Cashier[];
  firstShown: number;
  lastShown: number;
  total: number;
  loading: boolean;
  refetching: boolean;
}) {
  const actorOptions: MultiSelectOption[] = [
    ...cashiers.map((cashier) => ({ value: cashier.id, label: cashier.name })),
    { value: SYSTEM_TOKEN, label: "Sistem / Sinkronisasi" },
  ];
  const selectedActors = state.actors.map((actor) => (actor === null ? SYSTEM_TOKEN : actor));
  const groupOptions: MultiSelectOption[] = ACTIVITY_GROUPS.map((group) => ({
    value: group.id,
    label: group.label,
  }));

  return (
    <section
      aria-label="Filter aktivitas"
      className="flex flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
          <label htmlFor="activity-search" className="text-sm font-medium">
            Cari
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="activity-search"
              type="search"
              value={searchInput}
              onChange={(event) => onSearchInput(event.currentTarget.value)}
              placeholder="Cari nama, entitas, atau aksi…"
              className="pl-8"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Rentang tanggal</span>
          <div role="group" aria-label="Preset rentang tanggal" className="flex flex-wrap gap-1">
            {DATE_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={state.preset === preset.id ? "default" : "outline"}
                aria-pressed={state.preset === preset.id}
                onClick={() => onPreset(preset.id)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="activity-from" className="text-sm font-medium">
            Dari
          </label>
          <Input
            id="activity-from"
            type="date"
            value={state.fromDate}
            max={state.toDate === "" ? undefined : state.toDate}
            onChange={(event) =>
              onPatch({ fromDate: event.currentTarget.value, preset: "custom" })
            }
            className="w-40"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="activity-to" className="text-sm font-medium">
            Sampai
          </label>
          <Input
            id="activity-to"
            type="date"
            value={state.toDate}
            min={state.fromDate === "" ? undefined : state.fromDate}
            onChange={(event) => onPatch({ toDate: event.currentTarget.value, preset: "custom" })}
            className="w-40"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[190px] flex-col gap-1.5">
          <label htmlFor="activity-actor" className="text-sm font-medium">
            Pelaku
          </label>
          <MultiSelect
            id="activity-actor"
            label="Pelaku"
            options={actorOptions}
            selected={selectedActors}
            onChange={(tokens) =>
              onPatch({
                actors: tokens.map((token) => (token === SYSTEM_TOKEN ? null : token)),
              })
            }
          />
        </div>

        <div className="flex min-w-[190px] flex-col gap-1.5">
          <label htmlFor="activity-group" className="text-sm font-medium">
            Grup aksi
          </label>
          <MultiSelect
            id="activity-group"
            label="Grup aksi"
            options={groupOptions}
            selected={state.groups}
            onChange={(groups) =>
              onPatch({ groups: groups as ActivityFilterState["groups"] })
            }
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="activity-outcome" className="text-sm font-medium">
            Hasil
          </label>
          <Select
            value={state.outcome}
            onValueChange={(value) =>
              onPatch({ outcome: value as ActivityFilterState["outcome"] })
            }
          >
            <SelectTrigger id="activity-outcome" className="w-36">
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
          <label htmlFor="activity-source" className="text-sm font-medium">
            Sumber
          </label>
          <Select
            value={state.source}
            onValueChange={(value) =>
              onPatch({ source: value as ActivityFilterState["source"] })
            }
          >
            <SelectTrigger id="activity-source" className="w-44">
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

        <Button
          type="button"
          variant="ghost"
          onClick={onReset}
          disabled={!isFilterActive(state) && searchInput === ""}
        >
          <RotateCcw className="size-4" />
          Reset
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground">
        <span role="status" aria-live="polite">
          {loading
            ? "Memuat aktivitas…"
            : total === 0
              ? "Tidak ada aktivitas"
              : `Menampilkan ${firstShown.toLocaleString("id-ID")}–${lastShown.toLocaleString("id-ID")} dari ${total.toLocaleString("id-ID")}`}
        </span>
        {refetching ? (
          <span className="flex items-center gap-1.5">
            <Spinner when /> Menyegarkan…
          </span>
        ) : null}
      </div>
    </section>
  );
}
