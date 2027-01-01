import { METHOD_BASE_ID, METHODS, type DefaultableKind, type MethodKind } from "~/lib/constants";
import type { MethodCatalog } from "~/services/method";

/**
 * Every method id a kind can pay with: the named accounts inside it (QRIS
 * Mandiri, QRIS BNI) first, then its base method (Tunai, plain QRIS). Accounts
 * come first because a base method says less — `nextMethodId` walks this order,
 * so a transfer row prefers BCA/Mandiri over bare `Transfer`. The base id is
 * always in the list: it is what the built-in rows are, and what a kind falls
 * back to when its accounts are all taken.
 */
export function methodIdsOfKind(catalog: MethodCatalog, kind: MethodKind): string[] {
  const base = METHOD_BASE_ID[kind];
  const accounts = catalog.methods
    .filter((method) => method.kind === kind && method.internalName !== null && method.id !== base)
    .map((method) => method.id);
  return [...accounts, base];
}

/**
 * The method id a fresh row takes: the first kind in `METHODS` order that still
 * has a method nobody pays with yet, preferring the kind's configured default
 * account. Once every method is spoken for the rule no longer applies — the
 * same account may be paid twice, so the row falls back to plain cash and the
 * picker offers every method again.
 */
export function nextMethodId(
  catalog: MethodCatalog,
  taken: ReadonlySet<string>,
): string {
  for (const kind of METHODS) {
    const ids = methodIdsOfKind(catalog, kind);
    const preferred = kind === "cash" ? undefined : catalog.defaults[kind as DefaultableKind];
    if (preferred !== undefined && ids.includes(preferred) && !taken.has(preferred)) {
      return preferred;
    }
    const free = ids.find((id) => !taken.has(id));
    if (free !== undefined) return free;
  }
  return METHOD_BASE_ID.cash;
}
