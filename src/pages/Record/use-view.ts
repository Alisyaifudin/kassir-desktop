import { useSearchParams } from "~/services/route/react";
import { useCan } from "~/hooks/use-user";

export type RecordView = "detail" | "classify";

/**
 * Which right pane `/records` shows: the read-only record detail or the
 * classifier. Kept in the URL (`?view=classify`) so refresh, deep links and the
 * `selected` record survive the toggle; the list and selection stay shared.
 */
export function useViewMode() {
  const [search, setSearch] = useSearchParams();
  const can = useCan();
  const canClassify = can("classification.view");
  const raw: RecordView = search.get("view") === "classify" ? "classify" : "detail";
  const view: RecordView = canClassify ? raw : "detail";

  function setView(next: RecordView) {
    setSearch(
      (old) => {
        const params = new URLSearchParams(old);
        if (next === "classify") params.set("view", "classify");
        else params.delete("view");
        return params;
      },
      { replace: true },
    );
  }

  return { view, setView, canClassify } as const;
}
