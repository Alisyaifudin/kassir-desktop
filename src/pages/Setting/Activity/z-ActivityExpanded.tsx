import { renderActivity } from "~/lib/activity";
import { formatTime } from "~/lib/date";
import type { ActivityCard } from "./util-feed";
import { ActivityDetail } from "./z-ActivityDetail";

/**
 * The body shown when a row or card is expanded: the row's own detail for a
 * single statement, or each granular row (with its own detail) for a coalesced
 * burst. Shared by the phone card feed and the desktop table so both layouts
 * expand to exactly the same information.
 */
export function ActivityExpanded({ card }: { card: ActivityCard }) {
  if (card.count === 1) {
    const first = card.first;
    return <ActivityDetail row={first} rendered={renderActivity(first)} />;
  }

  return (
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
  );
}
