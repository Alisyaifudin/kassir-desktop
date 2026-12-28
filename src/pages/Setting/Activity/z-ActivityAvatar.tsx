import { RefreshCw, Settings2 } from "lucide-react";
import { activityActor } from "~/lib/activity";
import { cn } from "~/lib/utils";
import type { ActivityRow } from "~/services/activity";

/** Actor monogram, or a source glyph when the row has no human actor. */
export function ActivityAvatar({
  row,
  className,
}: {
  row: Pick<ActivityRow, "actorName" | "source">;
  className?: string;
}) {
  const name = activityActor(row);
  const anonymous = typeof row.actorName === "string" ? row.actorName.trim() === "" : true;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full border bg-secondary text-sm font-semibold text-secondary-foreground",
        className,
      )}
    >
      {anonymous ? (
        row.source === "sync" ? (
          <RefreshCw className="size-4" />
        ) : (
          <Settings2 className="size-4" />
        )
      ) : (
        name.charAt(0)
      )}
    </span>
  );
}
