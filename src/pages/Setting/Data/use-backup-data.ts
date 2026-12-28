import { useState } from "react";
import { Effect, Either } from "effect";
import { toast } from "sonner";
import { useMutation } from "~/components/Loader";
import { saveBackup, type BackupProgress } from "~/lib/backup";
import { log } from "~/lib/log";
import { service } from "~/services";
import { formatSize, messageOf } from "./util-file";
import { recordActivity } from "../util-activity";

export function useBackup() {
  const { pending, error, mutate } = useMutation(program);
  // `null` until the first frame: the bar's indeterminate state, and what tells
  // the panel that a run has not started yet.
  const [progress, setProgress] = useState<BackupProgress | null>(null);

  async function handleBackup() {
    setProgress(null);
    const result = await mutate(setProgress);
    setProgress(null);
    if (Either.isLeft(result)) {
      log.error(messageOf(result.left));
      return;
    }
    // `null` = the cashier cancelled the save dialog: silent, not "success".
    if (result.right !== null) {
      toast.success(`Cadangan ${formatSize(result.right.bytes)} disimpan ke ${result.right.path}`);
    }
  }

  return {
    handleBackup,
    progress,
    loading: pending,
    error: error === null ? null : messageOf(error),
  };
}

/**
 * The store is read before the dialog opens, so the archive is a moment in time
 * rather than two reads seconds apart.
 */
function program(onProgress: (progress: BackupProgress) => void) {
  return Effect.gen(function* () {
    const store = yield* service.store.entries();
    const saved = yield* saveBackup(store, onProgress);
    if (saved !== null) {
      yield* recordActivity({
        action: "data.backup",
        entity: "data",
        entityLabel: "Cadangan",
        detail: { bytes: saved.bytes },
      });
    }
    return saved;
  });
}
