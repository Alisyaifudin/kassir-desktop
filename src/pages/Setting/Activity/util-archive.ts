import { tz } from "~/lib/constants";
import { Temporal } from "temporal-polyfill";
import { dateInputOf, parseDateInput } from "./util-filter";

export type ArchiveMode = "all" | "through";

export type ArchiveDialogState = {
  open: boolean;
  mode: ArchiveMode;
  /** `YYYY-MM-DD` local date, used when `mode === "through"`. */
  date: string;
  submitting: boolean;
  /** Inline notice: validation error, empty result, or a failure message. */
  message: string | null;
  result: { type: "archived"; count: number; path: string } | null;
};

export type ArchiveDialogAction =
  | { type: "open"; now: number }
  | { type: "close" }
  | { type: "mode"; mode: ArchiveMode }
  | { type: "date"; date: string }
  | { type: "submit-start" }
  | { type: "submit-empty" }
  | { type: "submit-cancelled" }
  | { type: "submit-archived"; count: number; path: string }
  | { type: "submit-failed"; message: string };

export function initialArchiveDialog(now: number = Date.now()): ArchiveDialogState {
  return {
    open: false,
    mode: "all",
    date: dateInputOf(now),
    submitting: false,
    message: null,
    result: null,
  };
}

export function archiveDialogReducer(
  state: ArchiveDialogState,
  action: ArchiveDialogAction,
): ArchiveDialogState {
  switch (action.type) {
    case "open":
      return {
        ...initialArchiveDialog(action.now),
        open: true,
      };
    case "close":
      return { ...state, open: false, submitting: false, message: null };
    case "mode":
      return { ...state, mode: action.mode, message: null };
    case "date":
      return { ...state, date: action.date, mode: "through", message: null };
    case "submit-start":
      return { ...state, submitting: true, message: null, result: null };
    case "submit-empty":
      return { ...state, submitting: false, message: "Tidak ada aktivitas untuk diarsipkan." };
    case "submit-cancelled":
      return { ...state, open: false, submitting: false, message: null };
    case "submit-archived":
      return {
        ...state,
        open: false,
        submitting: false,
        message: null,
        result: { type: "archived", count: action.count, path: action.path },
      };
    case "submit-failed":
      return { ...state, submitting: false, message: action.message };
  }
}

export type ArchiveCutoff =
  | { ok: true; throughAt: number }
  | { ok: false; message: string };

/**
 * The inclusive cutoff sent to `activity.archive`. `Semua aktivitas` archives
 * through now; a chosen local day includes that whole day but never reaches
 * past the current moment.
 */
export function resolveArchiveCutoff(
  mode: ArchiveMode,
  date: string,
  now: number = Date.now(),
): ArchiveCutoff {
  if (mode === "all") return { ok: true, throughAt: now };
  const dayStart = parseDateInput(date);
  if (dayStart === null) return { ok: false, message: "Pilih tanggal arsip yang valid." };
  const end = Temporal.Instant.fromEpochMilliseconds(dayStart)
    .toZonedDateTimeISO(tz)
    .add({ days: 1 }).epochMilliseconds;
  return { ok: true, throughAt: Math.min(end - 1, now) };
}
