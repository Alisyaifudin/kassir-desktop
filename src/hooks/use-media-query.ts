import { useCallback, useSyncExternalStore } from "react";

/**
 * Subscribe to a CSS media query.
 *
 * Phone-only layout/behavior must use `max-sm` CSS or `useIsPhone()`. Desktop
 * widths are never classified as another device: at 1440px with 175% interface
 * zoom the CSS viewport is still ~823px, which must render the original desktop
 * UI byte-for-byte.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => {};
      }
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(query).matches;
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Phone-sized viewport, below Tailwind's `sm` breakpoint (40rem / 640px). */
export function useIsPhone(): boolean {
  return useMediaQuery("(max-width: 39.999rem)");
}
