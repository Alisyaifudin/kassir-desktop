import { Stream } from "effect";
import { useRef, useState } from "react";
import { useQuery, useStream } from "~/components/Loader";
import { service } from "~/services";
import type { ActivityError, ActivityFilter, ActivityRow } from "~/services/activity";

export type ActivityTableResult = {
  rows: ActivityRow[];
  total: number;
  /** First load, nothing on screen yet. */
  initialLoading: boolean;
  /** A filter/page/live refresh is in flight while previous rows stay visible. */
  refetching: boolean;
  error: ActivityError | null;
  retry: () => void;
};

/**
 * The desktop table's read side: one server page keyed by the filter, the page
 * (offset pagination), the page size and the service's live revision. The page
 * stays where the operator put it when a live event arrives; only the page's
 * contents refresh. A filter change resets the page in the caller.
 */
export function useActivityTable(
  filter: ActivityFilter,
  pageIndex: number,
  pageSize: number,
): ActivityTableResult {
  const [attempt, setAttempt] = useState(0);
  const filterKey = JSON.stringify(filter);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const changes = useStream(service.activity.changes);
  const revision = changes.type === "success" ? changes.data : 0;

  const page = useQuery(
    () =>
      Stream.fromEffect(
        service.activity.query(filterRef.current, {
          limit: pageSize,
          offset: pageIndex * pageSize,
        }),
      ),
    [filterKey, pageIndex, pageSize, revision, attempt],
    { keepPrevious: true },
  );

  const data = page.type === "success" ? page.data : null;

  return {
    rows: data?.rows ?? [],
    total: data?.total ?? 0,
    initialLoading: page.type === "init",
    refetching: page.type === "success" && page.refetching === true,
    error: page.type === "error" ? page.error : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
