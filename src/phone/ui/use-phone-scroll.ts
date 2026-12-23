import type { RefCallback } from "react";
import { useScrollOffset } from "~/hooks/use-scroll-offset";

/**
 * Canonical key for a phone scroll box: pathname + sorted params, minus the
 * transient overlay selection (`selected`) so closing an overlay returns to the
 * list's own slot. A suffix keeps stages, tabs and overlays apart inside one route.
 */
export function phoneSlot(pathname: string, search: string, suffix?: string): string {
  const params = new URLSearchParams(search);
  params.delete("selected");
  const query = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const base = query === "" ? pathname : `${pathname}?${query}`;
  return suffix === undefined || suffix === "" ? base : `${base}|${suffix}`;
}

/** Phone-only scroll memory over the shared `scroll` service's `phone` anchor. */
export function usePhoneScroll(slot: string | null): RefCallback<HTMLDivElement> {
  return useScrollOffset("phone", slot);
}
