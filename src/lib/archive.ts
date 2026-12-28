import { Effect } from "effect";
import { invoke } from "@tauri-apps/api/core";
import { IOError } from "./effect-error";
import { log } from "./log";

/**
 * Writes an Activity archive: the dialog and the SQLite-file write happen in
 * Rust (`src-tauri/src/archive.rs`), for the same reason as `export.ts` — the
 * fs plugin's write scope is narrowed to the app's own image and log
 * directories, so a frontend write to a path the cashier picked in a save
 * dialog would be rejected as `PathForbidden`.
 *
 * This side only hands over the archive's identity and cutoff; Rust copies the
 * matching rows out of `data.db`, creates the archive file, and hands back what
 * it wrote (path, row count, bytes, sha256). It returns `null` when the save
 * dialog is cancelled — an `Effect` failure means something actually went wrong.
 */

export type ActivityArchiveRequest = {
  /** ULID minted by the activity service; becomes the archive file's identity. */
  archiveId: string;
  appVersion: string;
  /** Rows with `activity_at <= cutoffAt` are archived. */
  cutoffAt: number;
  /** Suggested filename, already sanitised for Windows. */
  defaultName: string;
  deviceId: string | null;
};

export type ActivityArchiveSaved = {
  path: string;
  count: number;
  bytes: number;
  sha256: string;
  fromAt: number | null;
  toAt: number | null;
};

const FAILED = "Gagal menyimpan arsip aktivitas. Coba pilih folder lain.";

export function saveActivityArchive(
  request: ActivityArchiveRequest,
): Effect.Effect<ActivityArchiveSaved | null, IOError> {
  return Effect.tryPromise({
    try: () =>
      invoke<ActivityArchiveSaved | null>("export_activity_archive", {
        archiveId: request.archiveId,
        appVersion: request.appVersion,
        cutoffAt: request.cutoffAt,
        defaultName: request.defaultName,
        deviceId: request.deviceId,
      }),
    catch: (e) => {
      log.error(e instanceof Error ? e : String(e));
      return new IOError(e, FAILED);
    },
  });
}
