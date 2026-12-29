import { useMemo, useRef } from "react";
import { labelOf } from "~/services/report/period";
import { toReportData, type ReportData } from "~/services/report/print";
import type { ReportSnapshot } from "./data";

/**
 * The PDF model for one report snapshot.
 *
 * The returned object is the PDF effect's dependency, so identity matters: a
 * cache seed followed by the live stream confirming the same figures, or a
 * refetch that changes nothing, must not read as "new report" and make the
 * viewer reload the document. Keep the previous model whenever the content is
 * unchanged (ignoring `printedAt`, which is stamped on every build).
 */
export function useReportData(snapshot: ReportSnapshot): ReportData {
  const last = useRef<{ signature: string; data: ReportData } | null>(null);

  return useMemo(() => {
    const signature = JSON.stringify([
      snapshot.kind,
      snapshot.range.start,
      snapshot.range.end,
      snapshot.totals,
      snapshot.days,
      snapshot.info,
    ]);
    if (last.current !== null && last.current.signature === signature) {
      return last.current.data;
    }

    const data = toReportData({
      kind: snapshot.kind,
      rangeLabel: labelOf(snapshot.kind, snapshot.range),
      totals: snapshot.totals,
      days: snapshot.days,
      info: snapshot.info,
    });
    last.current = { signature, data };
    return data;
  }, [snapshot]);
}
