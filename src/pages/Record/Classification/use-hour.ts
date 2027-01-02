import { useSearchParams } from "~/services/route/react";

function getHour(search: URLSearchParams): number | null {
  const raw = search.get("hour");
  if (raw === null) return null;
  const hour = Number(raw);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

/**
 * An optional hour filter on the classification screen, kept in the URL.
 *
 * The Sankey's hourly bars link here with `hour=14`; the rail then shows only the
 * records whose effective time falls in that hour. Clearing the filter drops the
 * param and the selection together, because picking an hour is a new slice of the
 * day.
 */
export function useHour() {
  const [search, setSearch] = useSearchParams();
  const hour = getHour(search);
  function setHour(next: number | null) {
    setSearch(
      (old) => {
        const params = new URLSearchParams(old);
        if (next === null) params.delete("hour");
        else params.set("hour", next.toString());
        params.delete("selected");
        return params;
      },
      { replace: true },
    );
  }
  return [hour, setHour] as const;
}
