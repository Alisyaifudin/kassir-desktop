import { Effect, Either, Stream } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useStream } from "~/components/Loader";
import { service } from "~/services";
import type {
  ActivityCursor,
  ActivityError,
  ActivityFilter,
  ActivityRow,
} from "~/services/activity";
import { appendRows } from "./util-feed";

export const ACTIVITY_PAGE_SIZE = 50;

export type ActivityFeedResult = {
  rows: ActivityRow[];
  total: number;
  next: ActivityCursor | null;
  /** First load, nothing on screen yet. */
  initialLoading: boolean;
  /** A filter/live refresh is in flight while previous rows stay visible. */
  refetching: boolean;
  error: ActivityError | null;
  loadingMore: boolean;
  moreError: ActivityError | null;
  retry: () => void;
  loadMore: () => void;
};

type ExtraPages = {
  filterKey: string;
  rows: ActivityRow[];
  next: ActivityCursor | null;
};

/**
 * The activity feed's read side: the first page is a `useQuery` keyed by the
 * filter and the service's live revision, so a committed event or an archive
 * refreshes the first page without clearing the filter; "Muat lebih banyak"
 * appends cursor pages and live changes reset them to the fresh first page.
 */
export function useActivityFeed(filter: ActivityFilter): ActivityFeedResult {
  const [attempt, setAttempt] = useState(0);
  const filterKey = JSON.stringify(filter);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const changes = useStream(service.activity.changes);
  const revision = changes.type === "success" ? changes.data : 0;

  const first = useQuery(
    () =>
      Stream.fromEffect(service.activity.query(filterRef.current, { limit: ACTIVITY_PAGE_SIZE })),
    [filterKey, revision, attempt],
    { keepPrevious: true },
  );

  const [extra, setExtra] = useState<ExtraPages | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<ActivityError | null>(null);
  const generation = useRef(0);

  // A new filter, a live revision or a retry starts from the first page again.
  // Appended pages belong to the previous answer.
  useEffect(() => {
    generation.current += 1;
    setExtra(null);
    setLoadingMore(false);
    setMoreError(null);
  }, [filterKey, revision, attempt]);

  const firstData = first.type === "success" ? first.data : null;
  const currentExtra = extra !== null && extra.filterKey === filterKey ? extra : null;
  const rows =
    firstData === null
      ? []
      : currentExtra === null
        ? firstData.rows
        : appendRows(firstData.rows, currentExtra.rows);
  const next =
    firstData === null ? null : currentExtra === null ? firstData.next : currentExtra.next;

  const loadMore = useCallback(() => {
    if (loadingMore || next === null || firstData === null) return;
    const requestFilter = filterRef.current;
    const key = JSON.stringify(requestFilter);
    const cursor = next;
    const expected = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    void Effect.runPromise(
      service.activity.query(requestFilter, { cursor, limit: ACTIVITY_PAGE_SIZE }).pipe(
        Effect.either,
      ),
    ).then((result) => {
      if (generation.current !== expected) return;
      setLoadingMore(false);
      if (Either.isLeft(result)) {
        setMoreError(result.left);
        return;
      }
      const page = result.right;
      setExtra((current) => {
        const base =
          current !== null && current.filterKey === key ? current.rows : [];
        return {
          filterKey: key,
          rows: appendRows(base, page.rows),
          next: page.next,
        };
      });
    });
  }, [loadingMore, next, firstData]);

  return {
    rows,
    total: firstData?.total ?? 0,
    next,
    initialLoading: first.type === "init",
    refetching: first.type === "success" && first.refetching === true,
    error: first.type === "error" ? first.error : null,
    loadingMore,
    moreError,
    retry: () => setAttempt((value) => value + 1),
    loadMore,
  };
}
