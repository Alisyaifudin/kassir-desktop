import { useSearchParams } from "~/services/route/react";

/** What the report's main pane shows: the Sankey, or the printable document. */
export type ReportView = "sankey" | "dokumen";

function getView(search: URLSearchParams): ReportView {
  return search.get("view") === "dokumen" ? "dokumen" : "sankey";
}

/**
 * Which face of the report is open, kept in the URL.
 *
 * `sankey` is the default because it is the screen that can be read at a glance;
 * the PDF document is one click away. The write replaces the history entry, like
 * `/records`' mode tab.
 */
export function useView() {
  const [search, setSearch] = useSearchParams();
  const view = getView(search);
  function setView(next: ReportView) {
    setSearch(
      (old) => {
        const params = new URLSearchParams(old);
        if (next === "sankey") params.delete("view");
        else params.set("view", next);
        return params;
      },
      { replace: true },
    );
  }
  return [view, setView] as const;
}
