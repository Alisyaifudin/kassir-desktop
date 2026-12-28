import { CircleAlert } from "lucide-react";
import {
  activitySourceLabel,
  activityRoleLabel,
  type RenderedActivity,
} from "~/lib/activity";
import { cn } from "~/lib/utils";
import type { ActivityRow } from "~/services/activity";

function prettyDetail(detail: unknown): string | null {
  if (detail === null || detail === undefined) return null;
  try {
    return JSON.stringify(detail, null, 2);
  } catch {
    return null;
  }
}

/** Metadata, failure reason, before/after diff and the raw palette of a row. */
export function ActivityDetail({
  row,
  rendered,
  compact = false,
}: {
  row: ActivityRow;
  rendered: RenderedActivity;
  compact?: boolean;
}) {
  const raw = prettyDetail(row.detail);
  const actorDetail =
    row.actorName !== null && row.actorRole !== null
      ? `${rendered.actor} (${activityRoleLabel(row.actorRole)})`
      : rendered.actor;

  return (
    <div className={cn("flex flex-col gap-3", compact && "gap-2")}>
      {row.outcome === "failed" || rendered.reason !== null ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">
            {rendered.reason ?? "Operasi ini gagal."}
          </span>
        </div>
      ) : null}

      {rendered.diff.length > 0 ? (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full table-fixed border-collapse text-sm">
            <caption className="sr-only">Perubahan data</caption>
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="w-1/4 px-3 py-1.5 font-medium">
                  Kolom
                </th>
                <th scope="col" className="w-[37.5%] px-3 py-1.5 font-medium">
                  Sebelum
                </th>
                <th scope="col" className="w-[37.5%] px-3 py-1.5 font-medium">
                  Sesudah
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rendered.diff.map((change) => (
                <tr key={change.field}>
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">
                    {change.label}
                  </th>
                  <td className="px-3 py-1.5 break-words text-muted-foreground">
                    {change.from}
                  </td>
                  <td className="px-3 py-1.5 break-words font-medium text-foreground">
                    {change.to}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {rendered.details.length > 0 ? (
        <dl className="grid grid-cols-[minmax(96px,auto)_1fr] gap-x-4 gap-y-1 text-sm">
          {rendered.details.map((entry) => (
            <div key={entry.label} className="contents">
              <dt className="text-muted-foreground">{entry.label}</dt>
              <dd className="min-w-0 break-words">{entry.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-2 text-xs text-muted-foreground sm:grid-cols-4">
        <div className="flex min-w-0 flex-col">
          <dt>ID</dt>
          <dd className="truncate font-mono text-foreground select-all" title={row.id}>
            {row.id}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col">
          <dt>Entitas</dt>
          <dd className="truncate text-foreground" title={row.entity ?? undefined}>
            {row.entity ?? "—"}
            {row.entityLabel ? ` · ${row.entityLabel}` : ""}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col">
          <dt>Pelaku</dt>
          <dd className="truncate text-foreground" title={actorDetail}>
            {actorDetail}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col">
          <dt>Sumber &amp; hasil</dt>
          <dd className="truncate text-foreground">
            {activitySourceLabel(row.source)} · {row.outcome === "failed" ? "Gagal" : "Berhasil"}
          </dd>
        </div>
      </dl>

      {raw !== null ? (
        <details className="rounded-lg border bg-background px-3 py-1 text-xs text-muted-foreground">
          <summary className="cursor-pointer py-1 font-medium text-foreground">
            Data mentah
          </summary>
          <pre className="max-h-56 overflow-auto pb-2 font-mono break-words whitespace-pre-wrap">
            {raw}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
