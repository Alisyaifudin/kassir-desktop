import { analyze } from "./normalize";
import { gradeText } from "./quality";
import {
  createIndexCache,
  createMatcher,
  parseQuery,
  rankHits,
  type Hit,
  type Index,
  type Query,
  type Ranked,
} from "./index-cache";

/**
 * The charge-preset index for the Tambahan search on both cart screens.
 *
 * Unlike a listing an extra has only one searchable field — its name — but it
 * shares the rest of the product/listing ladder: normalised and diacritic-free
 * text, exact / token-set / prefix / token-prefix / inner / subsequence / typo
 * tiers, the same `0..9999` scale and query floor, and the same signature-gated
 * cache. A one-character query therefore only matches a boundary (like the
 * listing bar), while `ongks` or `grosr` still reach "Ongkos Kirim" / "Diskon
 * Grosir" instead of requiring a literal substring.
 */
export const EXTRA_FIELD = {
  name: 1,
} as const;

export type SearchableExtra = { id: string; name: string };

type Entry = {
  id: string;
  nameNorm: string;
  nameWords: string[];
};

type ExtraIndex = Index<Entry>;

function toEntry(extra: SearchableExtra): Entry {
  const name = analyze(extra.name);
  return { id: extra.id, nameNorm: name.norm, nameWords: name.words };
}

/** The field that affects matching — not the value, kind, flag or updated_at. */
function signatureOf(extras: SearchableExtra[]): string {
  const parts: string[] = [];
  for (const extra of extras) {
    parts.push(extra.id, "\u0000", extra.name, "\u0002");
  }
  return parts.join("");
}

const cache = createIndexCache<SearchableExtra, Entry>(signatureOf, toEntry);

/** Build a fresh index. Exported for tests; the app calls `getExtraIndex`. */
export function buildExtraIndex(extras: SearchableExtra[]): ExtraIndex {
  return cache.build(extras);
}

/** Rebuilds only when an extra's id or name changes. */
export function getExtraIndex(extras: SearchableExtra[]): ExtraIndex {
  return cache.get(extras);
}

export function resetExtraIndex(): void {
  cache.reset();
}

/** Score every extra against `rawQuery`, highest first. */
export function searchExtras(index: ExtraIndex, rawQuery: string): Hit[] {
  const query = parseQuery(rawQuery);
  if (query === null) return [];
  return rankHits(scoreExtras(index, query), query);
}

/** Every extra that matches `query` at all, with the tie-break signals. */
export function scoreExtras(index: ExtraIndex, query: Query): Ranked[] {
  const rows: Ranked[] = [];
  for (const entry of index.entries) {
    const matcher = createMatcher(entry.id, query);
    matcher.offerText(
      gradeText(entry.nameNorm, entry.nameWords, query.norm, query.words, query.options),
      EXTRA_FIELD.name,
      entry.nameNorm,
      entry.nameWords,
    );
    const row = matcher.result();
    if (row !== null) rows.push(row);
  }
  return rows;
}
