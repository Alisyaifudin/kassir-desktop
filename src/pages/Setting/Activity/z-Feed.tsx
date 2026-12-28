import { useMemo, useState } from "react";
import { CircleAlert, History, ListFilter } from "lucide-react";
import { useDelayedFlag } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { groupActivityFeed } from "./util-feed";
import { ActivityCard } from "./z-ActivityCard";
import type { ActivityFeedResult } from "./use-activity-feed";

/** Six placeholder rows, matching the real card height, inside the reserved floor. */
const FEED_FLOOR = "min-h-[420px]";

function FeedSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex items-start gap-3 rounded-lg border px-4 py-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyFeed({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        {filtered ? <ListFilter className="size-5" /> : <History className="size-5" />}
      </span>
      <p className="text-base font-medium">Belum ada aktivitas</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {filtered
          ? "Tidak ada aktivitas yang cocok dengan filter ini. Coba ubah atau reset filter."
          : "Setiap perubahan data dan tindakan pengguna akan tercatat di sini."}
      </p>
    </div>
  );
}

export function FeedError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-8 text-center"
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <CircleAlert className="size-5" />
      </span>
      <p className="text-base font-semibold">Gagal memuat aktivitas</p>
      <p className="max-w-md text-sm break-words text-muted-foreground">{message}</p>
      <Button type="button" variant="outline" onClick={onRetry} className="mt-1">
        Coba lagi
      </Button>
    </div>
  );
}

export function Feed({
  feed,
  now,
  filtered,
}: {
  feed: ActivityFeedResult;
  now: number;
  filtered: boolean;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const showSkeleton = useDelayedFlag(feed.initialLoading);
  const groups = useMemo(() => groupActivityFeed(feed.rows, now), [feed.rows, now]);

  function toggle(key: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className={FEED_FLOOR}>
      {feed.initialLoading ? (
        showSkeleton ? (
          <FeedSkeleton />
        ) : null
      ) : feed.error !== null ? (
        <FeedError message={feed.error.message} onRetry={feed.retry} />
      ) : feed.rows.length === 0 ? (
        <EmptyFeed filtered={filtered} />
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`activity-day-${group.key}`}>
              <h3
                id={`activity-day-${group.key}`}
                className="mb-2 text-sm font-semibold text-muted-foreground"
              >
                {group.label}
              </h3>
              <div className="flex flex-col gap-2">
                {group.cards.map((card) => (
                  <ActivityCard
                    key={card.key}
                    card={card}
                    expanded={expanded.has(card.key)}
                    onToggle={() => toggle(card.key)}
                  />
                ))}
              </div>
            </section>
          ))}

          {feed.moreError !== null ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <span className="min-w-0 break-words">{feed.moreError.message}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={feed.loadMore}
                disabled={feed.loadingMore}
              >
                Coba lagi
              </Button>
            </div>
          ) : null}

          {feed.next !== null ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={feed.loadMore}
              disabled={feed.loadingMore}
            >
              Muat lebih banyak <Spinner when={feed.loadingMore} />
            </Button>
          ) : feed.rows.length > 0 ? (
            <p className="text-center text-xs text-muted-foreground">
              Semua aktivitas sudah ditampilkan.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
