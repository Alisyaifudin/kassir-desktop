/**
 * Audit payloads for changes the server made on this device.
 *
 * The Activity vocabulary is the audit trail operators already read, so a row a
 * pull applied (or a blob it fetched) is written there with `source: "sync"` and
 * no actor. Every event carries the entity, its id and label, the before/after
 * diff, and — for the aggregate groups — which child rows changed.
 *
 * These builders only shape the Activity input. Turning it into INSERT
 * statements is `ActivityService.prepare`, wired at the sync service; the
 * statements ride in the same transaction as the change they describe.
 */
import type { Effect } from "effect";
import type { ActivityInput } from "../activity";
import type { Statement } from "../db";
import type { ChildDef, WireChildren, WireRow } from "./schema";

export type SyncAuditInput = ActivityInput;

/** Turns audit events into statements for the write's own transaction. */
export type SyncAuditRecorder = (
  inputs: readonly SyncAuditInput[],
) => Effect.Effect<Statement[]>;

export type FieldDiff = { from: unknown; to: unknown };
export type RowChanges = Record<string, FieldDiff>;

export type ChildChangeSet = {
  added: string[];
  removed: string[];
  changed: string[];
};
export type ChildrenChanges = Record<string, ChildChangeSet>;

export type SyncEntityOperation = "insert" | "update" | "delete";

function cell(row: WireRow | null | undefined, column: string): unknown {
  const value = row?.[column];
  return value === undefined ? null : value;
}

/**
 * The columns whose value differs between two copies of a row.
 *
 * An absent side (`undefined`/`null`) is the empty row, so an insert diffs from
 * null and a delete diffs to null. Unchanged columns are omitted, which keeps a
 * sync event as small as the edit that caused it.
 */
export function rowDiff(
  columns: readonly string[],
  before: WireRow | null | undefined,
  after: WireRow | null | undefined,
): RowChanges {
  const changes: RowChanges = {};
  for (const column of columns) {
    const from = cell(before, column);
    const to = cell(after, column);
    if (from !== to) changes[column] = { from, to };
  }
  return changes;
}

function childDiff(
  child: ChildDef,
  before: WireRow[],
  after: WireRow[],
): ChildChangeSet | null {
  const beforeById = new Map(before.map((row) => [String(row[child.pk]), row]));
  const afterById = new Map(after.map((row) => [String(row[child.pk]), row]));
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];

  for (const id of afterById.keys()) {
    if (!beforeById.has(id)) added.push(id);
  }
  for (const id of beforeById.keys()) {
    if (!afterById.has(id)) removed.push(id);
  }
  for (const [id, next] of afterById) {
    const previous = beforeById.get(id);
    if (previous === undefined) continue;
    if (child.columns.some((column) => cell(previous, column) !== cell(next, column))) {
      changed.push(id);
    }
  }

  if (added.length === 0 && removed.length === 0 && changed.length === 0) return null;
  return { added, removed, changed };
}

/** Which child rows of an aggregate were added, removed or edited. */
export function childrenDiff(
  children: readonly ChildDef[],
  before: WireChildren | null | undefined,
  after: WireChildren | null | undefined,
): ChildrenChanges {
  const changes: ChildrenChanges = {};
  for (const child of children) {
    const diff = childDiff(child, before?.[child.key] ?? [], after?.[child.key] ?? []);
    if (diff !== null) changes[child.key] = diff;
  }
  return changes;
}

export function entityAudit(input: {
  group: string;
  entity: string;
  entityId: string;
  entityLabel: string | null;
  operation: SyncEntityOperation;
  seq?: number | null;
  changes?: RowChanges;
  children?: ChildrenChanges;
}): ActivityInput {
  const detail: Record<string, unknown> = {
    group: input.group,
    operation: input.operation,
  };
  if (input.seq !== undefined && input.seq !== null) detail.seq = input.seq;
  if (input.changes !== undefined && Object.keys(input.changes).length > 0) {
    detail.changes = input.changes;
  }
  if (input.children !== undefined && Object.keys(input.children).length > 0) {
    detail.children = input.children;
  }
  return {
    action: "sync.entity_change",
    entity: input.entity,
    entityId: input.entityId,
    entityLabel: input.entityLabel,
    source: "sync",
    actor: null,
    detail,
  };
}

export function blobAudit(input: {
  kind: "image" | "combo_cover";
  id: string;
  name: string | null;
  version: number;
  sha256: string;
  byteSize: number | null;
  outcome: "downloaded" | "adopted";
}): ActivityInput {
  return {
    action: "sync.blob_change",
    entity: input.kind === "image" ? "image" : "combo",
    entityId: input.id,
    entityLabel: input.name,
    source: "sync",
    actor: null,
    detail: {
      kind: input.kind,
      version: input.version,
      sha256: input.sha256,
      ...(input.byteSize === null ? {} : { bytes: input.byteSize }),
      outcome: input.outcome,
    },
  };
}
