import type { SyncGroup } from "~/services/sync";

/**
 * Which sync groups a completed image job may have made dirty.
 *
 * The optimizer/verify commands write `images` and `combos` directly in Rust, so
 * they cannot go through a domain service's trigger bus. When rows were actually
 * retargeted, the page announces the affected groups so a connected live socket
 * pushes them immediately. File-only outcomes (swept orphans, reclaimed files,
 * skipped/missing pictures) must not trigger a cycle.
 *
 * `image_optimize_run` walks the product gallery (`images`) only; the integrity
 * pass walks both the gallery and `combos` covers. A change in either table is a
 * product-group or combo-group change respectively.
 */
export function optimizeChangedGroups(summary: {
  converted: number;
  renamed: number;
}): SyncGroup[] {
  return summary.converted + summary.renamed > 0 ? ["product"] : [];
}

export function verifyChangedGroups(summary: { repaired: number }): SyncGroup[] {
  return summary.repaired > 0 ? ["product", "combo"] : [];
}
