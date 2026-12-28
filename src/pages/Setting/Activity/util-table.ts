/**
 * Pagination helpers for the desktop activity table. The table pages server-side
 * (one query per page), so everything here is pure arithmetic the page and its
 * tests can share.
 */
export const DESKTOP_PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_DESKTOP_PAGE_SIZE = 50;

/** At least one page, even with zero rows. */
export function pageCountOf(total: number, pageSize: number): number {
  if (pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
}

/** 1-based inclusive range shown on the current page (`0–0` when empty). */
export function pageRangeOf(
  total: number,
  pageIndex: number,
  pageSize: number,
): { from: number; to: number } {
  if (total <= 0 || pageSize <= 0) return { from: 0, to: 0 };
  const from = pageIndex * pageSize + 1;
  const to = Math.min(total, (pageIndex + 1) * pageSize);
  return from > total ? { from: 0, to: 0 } : { from, to };
}

/** Keeps a 0-based page index inside the pages that still exist. */
export function clampPageIndex(pageIndex: number, total: number, pageSize: number): number {
  const last = pageCountOf(total, pageSize) - 1;
  return Math.min(Math.max(0, Math.floor(pageIndex)), last);
}
