import type { RecordLineName } from "~/services/record";
import { analyze } from "~/lib/search/normalize";
import { gradeText } from "~/lib/search/quality";
import {
  createIndexCache,
  createMatcher,
  parseQuery,
  rankHits,
  type Hit,
  type Index,
  type Query,
  type Ranked,
} from "~/lib/search/index-cache";

/**
 * The record day-list index. The unit is a record: its listing lines are the
 * goods rung up and its extras are the adjustments, so a query reaches a
 * transaction through either. The query ladder, score scale and signature cache
 * are shared with the product/listing/extra indexes; only the field weights are
 * this unit's own.
 */
export const RECORD_FIELD = {
  listing: 1,
  extra: 0.9,
} as const;

/** One record as the index sees it: the names of its listing lines and extras. */
export type SearchableRecord = {
  id: string;
  listings: string[];
  extras: string[];
};

type NameEntry = { norm: string; words: string[] };

type Entry = {
  id: string;
  listings: NameEntry[];
  extras: NameEntry[];
};

type RecordIndex = Index<Entry>;

function toNameEntry(value: string): NameEntry {
  const analyzed = analyze(value);
  return { norm: analyzed.norm, words: analyzed.words };
}

function toEntry(record: SearchableRecord): Entry {
  return {
    id: record.id,
    listings: record.listings.map(toNameEntry),
    extras: record.extras.map(toNameEntry),
  };
}

/** The fields that affect matching — not time, money, mode or payment method. */
function signatureOf(records: SearchableRecord[]): string {
  const parts: string[] = [];
  for (const record of records) {
    parts.push(record.id, "\u0000");
    for (const name of record.listings) parts.push("l:", name, "\u0001");
    for (const name of record.extras) parts.push("e:", name, "\u0001");
    parts.push("\u0002");
  }
  return parts.join("");
}

const cache = createIndexCache<SearchableRecord, Entry>(signatureOf, toEntry);

/**
 * Turns the day's flat listing/extra rows into one searchable unit per record.
 * Duplicate names on one record collapse to one entry.
 */
export function groupRecordLines(lines: readonly RecordLineName[]): SearchableRecord[] {
  const byRecord = new Map<
    string,
    { id: string; listings: Set<string>; extras: Set<string> }
  >();
  for (const line of lines) {
    let record = byRecord.get(line.recordId);
    if (record === undefined) {
      record = { id: line.recordId, listings: new Set(), extras: new Set() };
      byRecord.set(line.recordId, record);
    }
    if (line.kind === "listing") record.listings.add(line.name);
    else record.extras.add(line.name);
  }
  return [...byRecord.values()].map((record) => ({
    id: record.id,
    listings: [...record.listings],
    extras: [...record.extras],
  }));
}

/** Build a fresh index. Exported for tests; the app calls `getRecordIndex`. */
export function buildRecordIndex(records: SearchableRecord[]): RecordIndex {
  return cache.build(records);
}

/** Rebuilds only when a record id, listing name or extra name changes. */
export function getRecordIndex(records: SearchableRecord[]): RecordIndex {
  return cache.get(records);
}

export function resetRecordIndex(): void {
  cache.reset();
}

/** Score every record against `rawQuery`, highest first. */
export function searchRecords(index: RecordIndex, rawQuery: string): Hit[] {
  const query = parseQuery(rawQuery);
  if (query === null) return [];
  return rankHits(scoreRecords(index, query), query);
}

/** Every record that matches `query` at all, with the tie-break signals. */
export function scoreRecords(index: RecordIndex, query: Query): Ranked[] {
  const rows: Ranked[] = [];
  for (const entry of index.entries) {
    const matcher = createMatcher(entry.id, query);

    for (const name of entry.listings) {
      matcher.offerText(
        gradeText(name.norm, name.words, query.norm, query.words, query.options),
        RECORD_FIELD.listing,
        name.norm,
        name.words,
      );
    }

    for (const name of entry.extras) {
      matcher.offerText(
        gradeText(name.norm, name.words, query.norm, query.words, query.options),
        RECORD_FIELD.extra,
        name.norm,
        name.words,
      );
    }

    const row = matcher.result();
    if (row !== null) rows.push(row);
  }
  return rows;
}
