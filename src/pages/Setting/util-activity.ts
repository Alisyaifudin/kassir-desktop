import { Effect } from "effect";
import { log } from "~/lib/log";
import { service } from "~/services";
import type { ActivityInput } from "~/services/activity";

/**
 * Writes one activity row for a page-side data flow (export, import, backup,
 * image shrink). These actions live in the page, not in a service, and their
 * result is the user's file — a failed audit insert is logged and swallowed so
 * it can never turn a saved export into an error dialog.
 */
export function recordActivity(input: ActivityInput): Effect.Effect<void> {
  return service.activity.record(input).pipe(
    Effect.catchAll((error) =>
      Effect.sync(() => log.error(`activity: gagal mencatat ${input.action}: ${error.message}`)),
    ),
  );
}
