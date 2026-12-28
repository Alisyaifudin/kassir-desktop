import { ChevronDown } from "lucide-react";
import { activitySourceLabel, renderActivity } from "~/lib/activity";
import { formatTime } from "~/lib/date";
import { cn } from "~/lib/utils";
import { Badge } from "~/components/ui/badge";
import type { ActivityCard as Card } from "./util-feed";
import { ActivityAvatar } from "./z-ActivityAvatar";
import { ActivityDetail } from "./z-ActivityDetail";

/** One feed card: a single row, or a coalesced burst that expands to its rows. */
export function ActivityCard({
  card,
  expanded,
  onToggle,
}: {
  card: Card;
  expanded: boolean;
  onToggle: () => void;
}) {
  const first = card.first;
  const rendered = renderActivity(first);
  const panelId = `activity-card-${first.id}`;
  const entityLabel = first.entityLabel ?? first.entity;

  return (
    <article className="overflow-hidden rounded-lg border bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/40 focus-visible:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
      >
        <ActivityAvatar row={first} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <time
              dateTime={new Date(first.at).toISOString()}
              className="text-xs tabular-nums text-muted-foreground"
            >
              {formatTime(first.at, "short")}
            </time>
            {card.count > 1 ? (
              <Badge variant="secondary">{card.count} perubahan</Badge>
            ) : null}
            {first.outcome === "failed" ? (
              <Badge className="border-transparent bg-destructive/10 text-destructive">
                Gagal
              </Badge>
            ) : null}
            {first.source !== "ui" ? (
              <Badge variant="outline" className="text-muted-foreground">
                {activitySourceLabel(first.source)}
              </Badge>
            ) : null}
          </span>
          <span className="text-base break-words">{rendered.title}</span>
          {entityLabel !== null && entityLabel !== "" ? (
            <span className="truncate text-xs text-muted-foreground">{entityLabel}</span>
          ) : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-180",
          )}
        />
      </button>

      {expanded ? (
        <div id={panelId} className="border-t bg-muted/20 px-4 py-3">
          {card.count === 1 ? (
            <ActivityDetail row={first} rendered={rendered} />
          ) : (
            <ol className="flex flex-col gap-3">
              {card.rows.map((row) => {
                const rowRendered = renderActivity(row);
                return (
                  <li
                    key={row.id}
                    className="flex flex-col gap-2 border-b pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-start gap-2">
                      <time
                        dateTime={new Date(row.at).toISOString()}
                        className="mt-0.5 shrink-0 text-xs tabular-nums text-muted-foreground"
                      >
                        {formatTime(row.at, "short")}
                      </time>
                      <p className="min-w-0 text-sm break-words">{rowRendered.title}</p>
                    </div>
                    <ActivityDetail row={row} rendered={rowRendered} compact />
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ) : null}
    </article>
  );
}
