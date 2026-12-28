import { Effect, Stream } from "effect";
import { useState } from "react";
import { useQuery } from "~/components/Loader";
import { service } from "~/services";
import type { ActivityArchiveRow, ActivityError } from "~/services/activity";

export type ActivityArchivesResult = {
  rows: ActivityArchiveRow[];
  loading: boolean;
  error: ActivityError | null;
  refresh: () => void;
};

/** The archive ledger, re-read after an archive lands (or on retry). */
export function useActivityArchives(): ActivityArchivesResult {
  const [attempt, setAttempt] = useState(0);
  const res = useQuery(
    () => Stream.fromEffect(service.activity.archives()),
    [attempt],
  );
  return {
    rows: res.type === "success" ? res.data : [],
    loading: res.type === "init",
    error: res.type === "error" ? res.error : null,
    refresh: () => setAttempt((value) => value + 1),
  };
}

/** Runs one archive request and reports its typed outcome. */
export function useArchiveAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ActivityError | null>(null);

  async function archive(throughAt: number) {
    setPending(true);
    setError(null);
    const result = await Effect.runPromise(
      service.activity.archive({ throughAt }).pipe(Effect.either),
    );
    setPending(false);
    if (result._tag === "Left") {
      setError(result.left);
      return { ok: false as const, error: result.left };
    }
    return { ok: true as const, result: result.right };
  }

  return { archive, pending, error };
}
