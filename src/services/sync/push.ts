/**
 * Push → acknowledge (`SYNC-V2.md` §4).
 *
 * One batch is a list of bare frames — rows for the simple groups, one whole
 * aggregate per record — at most the group's frame/byte bound, in the group's
 * dependency order. A fresh request with no session, no upload id and no offset
 * (§4.1 "state: none"). Each frame is idempotent in both directions, so a failed
 * batch is simply sent again whole (§4.5).
 *
 * The ack is where `*_sync_at` finally moves: the server's `seq` becomes the
 * row's marker, which is what takes it out of the next batch. A `stale` ack
 * carries the server's winning row/aggregate, which is merged immediately (merge
 * point C) so this device repairs itself instead of waiting for the next pull.
 * An ack is applied only to the row/record still carrying the clock that was sent
 * (§4.12).
 */
import { Context, Effect } from "effect";
import type { DatabaseService } from "../db";
import { log } from "~/lib/log";
import { SyncError } from ".";
import {
  encodeAggregateFrame,
  encodeRowFrame,
  parseLine,
  parsePushFrame,
  type AckFrame,
} from "./frames";
import {
  readLocal,
  readLocalAggregates,
  staleStatements,
  type LocalAggregate,
  type MergeExecutor,
} from "./merge";
import {
  childrenDiff,
  entityAudit,
  rowDiff,
  type SyncAuditInput,
  type SyncAuditRecorder,
} from "./audit";
import { toSyncError } from "./pull";
import { backoffMs, isRetryable } from "./retry";
import { labelOf } from "./label";
import {
  GROUPS,
  TABLES,
  clockOf,
  emptyChildren,
  idOf,
  toCanonicalChild,
  toCanonicalRow,
  type ChildDef,
  type EntityDef,
  type SyncGroup,
  type WireChildren,
  type WireRow,
} from "./schema";
import {
  countUnsyncedProductSql,
  countUnsyncedSql,
  inProductScope,
  markSyncedStatement,
  selectChildrenByRecordsSql,
  selectUnsyncedAggregateSql,
  selectUnsyncedProductSql,
  selectUnsyncedSql,
} from "./sql";
import { consumeLines, type Endpoint, type MergeStatement, type SyncTransport } from "./transport";

type DatabaseServiceImpl = Context.Tag.Service<typeof DatabaseService>;

/**
 * Records whose ids one child query may name.
 *
 * A batch is at most `pushFrames` (1000) records, and this mirrors `merge.ts`'s
 * `IN_CHUNK` so both sides of sync stay inside the same conservative
 * placeholder bound.
 */
const CHILD_READ_CHUNK = 400;

/**
 * Batches one push may send before it stops and says what is still owed.
 *
 * The contract's algorithm (§4.6) ends on an empty batch, never on a count. This
 * bound is only a runaway guard for a till whose own writes outrun the network:
 * it used to be `5`, which meant a first upload stopped dead at
 * `5 × pushFrames` = 5000 rows per group and reported success — a shop with a
 * 6000-row catalogue ended up with exactly 5000 of everything on the other
 * device, and no screen anywhere said a row was missing.
 */
const PASS_LIMIT = 1000;
/** Attempts at one batch before the cycle gives up; the next run retries it. */
const MAX_ATTEMPTS = 5;

/**
 * Lines one batch may have refused before the push stops repairing it.
 *
 * A `400 bad_frame` names one line (§4.5), and the contract's answer is "fix that
 * line and resend". The client cannot rewrite a row it read from the database, so
 * it does the next best thing: drop that line, send the rest, and leave the row
 * owed — which is what the screen already has a word for (`remaining`). The bound
 * keeps a batch of a thousand rows from becoming a thousand requests, and a batch
 * that is *mostly* refused is a client bug worth failing loudly.
 */
const MAX_REPAIRS = 5;

/** One encoded frame, ready to send and to match an ack against. */
export type Frame = {
  entity: string;
  id: string;
  /** The clock this device uploaded — the guard for an ack (§4.12); `0` for append-only. */
  clock: number;
  /** The NDJSON line, without its terminating newline. */
  line: string;
  /** The record aggregate's children, for a `stale` ack's compare-and-set. */
  children?: WireChildren;
  /**
   * The product this row belongs to, for the groups that have one.
   *
   * Carried so the cycle can fold the stock projection for the journal it just
   * uploaded: the rows the server accepted never come back through the pull (§9.2
   * — the closing pull drops this device's own entries), so the fold has to happen
   * where the push still knows which products they were.
   */
  productId?: string;
};

export type PushDeps = {
  db: DatabaseServiceImpl;
  transport: SyncTransport;
  endpoint: Endpoint;
  group: SyncGroup;
  execute: MergeExecutor;
  /** Emits activity INSERTs for server-won `stale` repairs. */
  audit?: SyncAuditRecorder;
  /**
   * Narrow the push to one product's dirty rows and post them through the
   * scoped route (`SYNC-V2-ONE-PRODUCT.md` §3.4). Omit for a full group push.
   */
  productId?: string;
  /**
   * Batches this push may send, when the caller wants a tighter bound than the
   * runaway guard. A scoped product push asks for its own (§ `one-product.ts`).
   */
  maxPasses?: number;
  /**
   * Rows/aggregates owed, when the caller already counted them.
   *
   * The cycle counts them once while it plans the bar, so re-counting here would
   * be a second scan of every unsynced table for a number the screen already
   * has. Omitted, the push counts for itself.
   */
  expected?: number;
  onProgress?: (progress: {
    entity: string | null;
    done: number;
    total: number;
    /** Bytes posted so far, across every batch of this push. */
    bytes: number;
  }) => void;
  /**
   * One callback per batch that reached an ack, with each frame's own status.
   *
   * The screen's log wants a line per row, and the ack is per frame: this is the
   * one place where `stale` can be attributed to a row instead of counted. A
   * batch that failed before its ack never reports — nothing happened to those
   * rows, and the next run sends them again.
   */
  onFrames?: (frames: readonly PushLogFrame[]) => void;
};

/** One acknowledged frame, as the log sees it. */
export type PushLogFrame = {
  entity: string;
  /** The row's own name, or `null` when it has none (`label.ts`). */
  label: string | null;
  ack: "applied" | "noop" | "stale";
};

/**
 * One line the server refused with `400 bad_frame`, and would refuse again.
 *
 * Named rather than counted: the row is still owed (it stays dirty, so `remaining`
 * counts it and the next run sends it again), and the operator needs the server's
 * sentence to know which row and which column to fix.
 */
export type PushRejection = {
  entity: string;
  /** The row's id: what a later pass in this same call must not offer again. */
  id: string;
  /** The row's own name, or `null` when it has none (`label.ts`). */
  label: string | null;
  /** The server's message, which names the column, the value and the line. */
  message: string;
};

export type PushOutcome = {
  /** Frames the server acknowledged, whatever the outcome. */
  pushed: number;
  /** Frames the server's copy won. */
  stale: number;
  /** Bytes this push put on the wire. */
  bytes: number;
  /**
   * The log entries this push created, by their `seq`.
   *
   * Only `applied` acks carry one: a `noop`/`stale` frame wrote nothing, so the
   * entry it names belongs to whoever wrote it first. The cycle hands these to the
   * closing pull, which drops them — they are this device's own rows coming back, a
   * `noop` by construction, and on a first upload that is the entire catalogue.
   */
  written: readonly number[];
  /**
   * The products whose journal entries the server accepted, for the groups that
   * keep one.
   *
   * `stocks` is a projection of that journal (§8.7), and the projection is folded
   * on the pull side — which no longer sees this device's own uploads. So the push
   * names them, and the cycle folds them once the batch is acked.
   */
  appliedJournal: readonly string[];
  /**
   * Lines the server refused, one entry each, so the log can name them.
   *
   * These rows are *not* marked sent: a rejected frame is a row the server does not
   * have, and claiming otherwise is the one lie this channel must never tell.
   */
  rejected: readonly PushRejection[];
  /**
   * Rows/records still owed after this push.
   *
   * Non-zero only when the loop stopped before the unsync set drained — the
   * runaway guard, a refused line, or a server that acked fewer frames than it was
   * sent. It is reported so a run that leaves work behind cannot call itself
   * finished.
   */
  remaining: number;
};

/** Reads one batch of aggregates' child sets, one query per set at a time. */
function readChildrenFor(
  db: DatabaseServiceImpl,
  group: SyncGroup,
  childrenOf: readonly ChildDef[],
  parentIds: readonly string[],
): Effect.Effect<Map<string, WireChildren>, SyncError> {
  return Effect.gen(function* () {
    const byParent = new Map<string, WireChildren>();
    for (const id of parentIds) byParent.set(id, emptyChildren(group));

    // Ids per statement, matching `merge.ts`'s IN bound: one placeholder each.
    for (let start = 0; start < parentIds.length; start += CHILD_READ_CHUNK) {
      const slice = parentIds.slice(start, start + CHILD_READ_CHUNK);
      for (const child of childrenOf) {
        const rows = yield* db
          .selectMany<Record<string, unknown>>(
            selectChildrenByRecordsSql(child, slice.length),
            [...slice],
          )
          .pipe(
            Effect.mapError(
              (error) =>
                new SyncError({
                  message: `Sinkronisasi ${child.key} gagal dibaca: ${error.message}`,
                }),
            ),
          );
        for (const raw of rows) {
          const children = byParent.get(String(raw["parent_key"]));
          if (children === undefined) continue;
          // `toCanonicalChild` reads only the child's own columns, so the extra
          // parent key the batched select returns is not part of the frame.
          (children[child.key] ??= []).push(toCanonicalChild(child, raw));
        }
      }
    }
    return byParent;
  });
}

function bytesOf(line: string): number {
  // One `\n` per line, and the bound is on the uncompressed body (§4.1, §16.1).
  return new TextEncoder().encode(`${line}\n`).length;
}

/**
 * One batch, ready to post, with the bytes it will put on the wire.
 *
 * `bytes` is the compressed-identity body size the server's `push_bytes` bound
 * is measured in (§4.1, §16.1) — and, since the batch is sent as it is built,
 * also the upload byte counter the screen shows.
 */
type Batch = { frames: Frame[]; bytes: number; labels: (string | null)[] };

/**
 * Reads the next batch: entities in the group's push order, within the frame and
 * byte bounds. A record never splits across frames or requests.
 */
function readBatch(
  db: DatabaseServiceImpl,
  group: SyncGroup,
  productId?: string,
): Effect.Effect<Batch, SyncError> {
  return Effect.gen(function* () {
    const def = GROUPS[group];
    const frames: Frame[] = [];
    // Parallel to `frames`: the row's name, read from the same canonical row the
    // frame was encoded from. Not on `Frame` — that is the wire contract, and a
    // display label has no business crossing it.
    const labels: (string | null)[] = [];
    let bytes = 0;

    const fits = (lineBytes: number): boolean => bytes + lineBytes <= def.pushBytes;

    for (const entity of def.entities) {
      const remaining = def.pushFrames - frames.length;
      if (remaining <= 0) break;
      // A scoped push covers one product's baggage; a group-wide entity (a
      // category) is not in it, and has no `product_id` to filter on.
      if (productId !== undefined && !inProductScope(entity)) continue;

      if (entity.kind === "aggregate") {
        const rows = yield* db
          .selectMany<Record<string, unknown>>(selectUnsyncedAggregateSql(entity, remaining))
          .pipe(
            Effect.mapError(
              (error) =>
                new SyncError({
                  message: `Sinkronisasi ${entity.entity} gagal dibaca: ${error.message}`,
                }),
            ),
          );
        // The children of the whole batch in one query per child set, not one
        // per aggregate: `readChildrenFor` is the reason a push batch is not
        // 5,000 statements. Read for every candidate header, including ones the
        // byte bound drops below — the rows come back together either way.
        const headers = rows.map((raw) => toCanonicalRow(entity, raw));
        const childSets = yield* readChildrenFor(
          db,
          group,
          def.children ?? [],
          headers.map((row) => idOf(entity, row)),
        );
        for (const row of headers) {
          const id = idOf(entity, row);
          const children = childSets.get(id) ?? emptyChildren(group);
          const line = encodeAggregateFrame(entity.entity, row, children);
          const size = bytesOf(line);
          if (!fits(size)) {
            if (frames.length === 0) {
              // A record over the 8 MB push bound cannot be sent at all; surface
              // it rather than silently skipping it (§8.8, §10 not-guaranteed 11).
              return yield* Effect.fail(
                new SyncError({
                  message: `Catatan ${id} terlalu besar untuk disinkronkan (lebih dari 8 MB)`,
                  code: "payload_too_large",
                  status: 413,
                }),
              );
            }
            return { frames, bytes, labels };
          }
          frames.push({ entity: entity.entity, id, clock: clockOf(entity, row), line, children });
          labels.push(labelOf(entity.entity, row));
          bytes += size;
        }
        continue;
      }

      const rows = yield* db
        .selectMany<Record<string, unknown>>(
          productId === undefined
            ? selectUnsyncedSql(entity, remaining)
            : selectUnsyncedProductSql(entity, remaining),
          productId === undefined ? undefined : [productId],
        )
        .pipe(
          Effect.mapError(
            (error) =>
              new SyncError({
                message: `Sinkronisasi ${entity.entity} gagal dibaca: ${error.message}`,
              }),
          ),
        );
      for (const raw of rows) {
        const row = toCanonicalRow(entity, raw);
        const line = encodeRowFrame(entity.entity, row);
        const size = bytesOf(line);
        if (!fits(size)) {
          if (frames.length === 0) {
            // A single row over 1 MB is not something the desktop writes, but a
            // corrupt row must not stall the group forever.
            return yield* Effect.fail(
              new SyncError({
                message: `Data ${entity.entity} terlalu besar untuk disinkronkan`,
                code: "payload_too_large",
                status: 413,
              }),
            );
          }
          return { frames, bytes, labels };
        }
        const productId = row["product_id"];
        frames.push({
          entity: entity.entity,
          id: idOf(entity, row),
          clock: clockOf(entity, row),
          line,
          ...(typeof productId === "string" ? { productId } : {}),
        });
        labels.push(labelOf(entity.entity, row));
        bytes += size;
      }
    }
    return { frames, bytes, labels };
  });
}

/**
 * How many rows/aggregates this device owes the server right now.
 *
 * Read once per push so the progress bar has a denominator that does not move
 * with every batch: a total recomputed per batch makes the bar jump around, and
 * the user reads that as going backwards. The cycle reads it once more, before
 * the pull, to weigh the push against the pull in the plan behind the bar — and
 * hands that number back in `expected`, so the push itself never counts twice.
 */
export function countUnsynced(
  db: DatabaseServiceImpl,
  group: SyncGroup,
  productId?: string,
): Effect.Effect<number, SyncError> {
  return Effect.gen(function* () {
    let total = 0;
    for (const entity of GROUPS[group].entities) {
      if (productId !== undefined && !inProductScope(entity)) continue;
      const rows = yield* db
        .selectMany<{ total: number }>(
          productId === undefined
            ? countUnsyncedSql(entity)
            : countUnsyncedProductSql(entity),
          productId === undefined ? undefined : [productId],
        )
        .pipe(
          Effect.mapError(
            (error) =>
              new SyncError({
                message: `Sinkronisasi ${entity.entity} gagal dibaca: ${error.message}`,
              }),
          ),
        );
      total += rows[0]?.total ?? 0;
    }
    return total;
  });
}

/** True when the failure is worth re-sending the same batch for (§4.11). */
export { isRetryable };

type Acks = { acks: AckFrame[] };

/**
 * Posts one batch and collects the ack stream.
 *
 * Collecting first and writing second keeps every `*_sync_at` update in Effect
 * land and keeps an interrupted fiber from leaving a half-applied ack batch.
 */
function postBatch(deps: PushDeps, frames: readonly Frame[]): Effect.Effect<Acks, SyncError> {
  return Effect.gen(function* () {
    const body = `${frames.map((frame) => frame.line).join("\n")}\n`;
    const stream =
      deps.productId === undefined
        ? deps.transport.push(deps.endpoint, { group: deps.group, body })
        : deps.transport.productPush(deps.endpoint, { productId: deps.productId, body });

    const acks: AckFrame[] = [];
    yield* Effect.tryPromise({
      try: () =>
        consumeLines(stream, (line) => {
          const frame = parsePushFrame(parseLine(line));
          if (frame.t === "ack") acks.push(frame);
        }),
      catch: toSyncError,
    }).pipe(Effect.onInterrupt(() => Effect.sync(() => stream.cancel())));

    return { acks };
  });
}

/** Posts one batch, retrying a transport/5xx failure with exponential backoff. */
function postWithRetry(deps: PushDeps, frames: readonly Frame[]): Effect.Effect<Acks, SyncError> {
  const attempt = (remaining: number): Effect.Effect<Acks, SyncError> =>
    postBatch(deps, frames).pipe(
      Effect.catchAll((error) => {
        if (remaining <= 1 || !isRetryable(error)) return Effect.fail(error);
        const wait = backoffMs(MAX_ATTEMPTS - remaining);
        log.info(`sync: push retry in ${wait}ms after "${error.code ?? "transport"}": ${error.message}`);
        return Effect.sleep(`${wait} millis`).pipe(Effect.flatMap(() => attempt(remaining - 1)));
      }),
    );
  return attempt(MAX_ATTEMPTS);
}

/**
 * Posts one batch, and when the server refuses a single line, drops that line and
 * sends the rest.
 *
 * `400 bad_frame` carries the 0-based line the server could not accept, and one
 * transaction means *nothing* in that batch landed (§8.1) — so resending the batch
 * minus that one line is always correct, and the refused row stays dirty for the
 * next run. Without this, one unrepresentable row (an empty `listing_code`, a null
 * the dictionary does not allow) fails the group's whole push on every cycle, and
 * the catalogue behind it never reaches the server.
 *
 * `index` is a position in the *body that was sent*, not in `frames`: each repair
 * removes one line, so the numbers shift. `kept` carries the original positions and
 * is what the caller maps back through.
 */
function postRepairing(
  deps: PushDeps,
  frames: readonly Frame[],
  labels: readonly (string | null)[],
): Effect.Effect<
  {
    acks: Acks;
    frames: Frame[];
    labels: (string | null)[];
    rejected: PushRejection[];
  },
  SyncError
> {
  const attempt = (
    kept: readonly number[],
    rejected: PushRejection[],
  ): Effect.Effect<
    { acks: Acks; kept: readonly number[]; rejected: PushRejection[] },
    SyncError
  > =>
    postWithRetry(
      deps,
      kept.map((index) => frames[index]!),
    ).pipe(
      Effect.map((acks) => ({ acks, kept, rejected })),
      Effect.catchAll((error) => {
        const refusal = error.index;
        // Only a `bad_frame` names a line, and only a position inside the body
        // identifies one. Everything else is the group's failure, not a row's.
        if (error.code !== "bad_frame" || refusal === undefined) return Effect.fail(error);
        if (refusal < 0 || refusal >= kept.length) return Effect.fail(error);
        if (rejected.length >= MAX_REPAIRS) return Effect.fail(error);

        const position = kept[refusal]!;
        const frame = frames[position]!;
        log.info(
          `sync: server menolak baris ${refusal} (${frame.entity} ${frame.id}) — dilewati: ${error.message}`,
        );
        return attempt(
          [...kept.slice(0, refusal), ...kept.slice(refusal + 1)],
          [
            ...rejected,
            {
              entity: frame.entity,
              id: frame.id,
              label: labels[position] ?? null,
              message: error.message,
            },
          ],
        );
      }),
    );

  return attempt(
    frames.map((_, index) => index),
    [],
  ).pipe(
    Effect.map((outcome) => ({
      acks: outcome.acks,
      frames: outcome.kept.map((index) => frames[index]!),
      labels: outcome.kept.map((index) => labels[index] ?? null),
      rejected: outcome.rejected,
    })),
  );
}

/**
 * The products these frames' journal entries belong to, when the server accepted
 * them.
 *
 * Only `applied`: a `noop`/`stale` frame changed nothing here or there, so nothing
 * needs folding. Used by the product group to keep `stocks` in step with the journal
 * it just uploaded.
 */
function foldedProducts(frames: readonly Frame[], applied: readonly number[]): string[] {
  const out = new Set<string>();
  for (const index of applied) {
    const frame = frames[index];
    if (frame === undefined || frame.entity !== "product_event") continue;
    if (frame.productId !== undefined) out.add(frame.productId);
  }
  return [...out];
}

/**
 * Applies one batch's acks: markers for `applied`/`noop`, the server's
 * row/aggregate for `stale`, all in one transaction.
 *
 * An ack whose index has no frame is a server/client disagreement about the
 * batch; the frame cannot be identified, so it is dropped rather than marking the
 * wrong row as sent.
 */
function applyAcks(
  deps: PushDeps,
  frames: readonly Frame[],
  acks: readonly AckFrame[],
): Effect.Effect<
  { pushed: number; stale: number; written: number[]; appliedJournal: string[] },
  SyncError
> {
  return Effect.gen(function* () {
    const statements: MergeStatement[] = [];
    const written: number[] = [];
    const appliedIndexes: number[] = [];
    const staleEntries: Array<{
      ack: Extract<AckFrame, { s: "stale" }>;
      frame: Frame;
      def: EntityDef;
    }> = [];
    let stale = 0;
    let pushed = 0;

    for (const ack of acks) {
      const frame = frames[ack.i];
      if (frame === undefined) continue;
      pushed += 1;
      // An applied frame is an entry this device just created; its seq is the one
      // the closing pull will hand straight back.
      if (ack.s === "applied") {
        if (ack.seq > 0) written.push(ack.seq);
        appliedIndexes.push(ack.i);
      }
      const def: EntityDef | undefined = TABLES[ack.e];
      if (def === undefined) continue;
      if (ack.s === "stale") {
        stale += 1;
        staleEntries.push({ ack, frame, def });
        continue;
      }
      statements.push(markSyncedStatement(def, frame.id, ack.seq, frame.clock));
    }

    const audits: SyncAuditInput[] = [];
    if (staleEntries.length > 0) {
      const idsByEntity = new Map<string, Set<string>>();
      const aggregateIds = new Set<string>();
      for (const entry of staleEntries) {
        const id = idOf(entry.def, entry.ack.row);
        if (entry.def.kind === "aggregate") {
          aggregateIds.add(id);
        } else {
          let set = idsByEntity.get(entry.def.entity);
          if (set === undefined) {
            set = new Set();
            idsByEntity.set(entry.def.entity, set);
          }
          set.add(id);
        }
      }
      const localRows =
        idsByEntity.size === 0
          ? new Map()
          : yield* readLocal(deps.db, deps.group, idsByEntity);
      const localAggregates =
        aggregateIds.size === 0
          ? new Map<string, LocalAggregate>()
          : yield* readLocalAggregates(deps.db, deps.group, [...aggregateIds]);
      const groupChildren = GROUPS[deps.group].children ?? [];
      const auditing = deps.audit !== undefined;

      for (const { ack, frame, def } of staleEntries) {
        // The server's copy is the truth; overwrite it unless the local
        // row/aggregate was edited after this frame left (`since` = the clock we
        // uploaded). For record, the children come with it (§4.4).
        statements.push(
          ...staleStatements(def, GROUPS[def.group].children, ack.row, ack.ch, ack.seq, frame.clock),
        );
        if (!auditing) continue;

        const id = idOf(def, ack.row);
        if (def.kind === "aggregate") {
          const before = localAggregates.get(id);
          if (!forceApplies(def, before?.header, ack.row, frame.clock)) continue;
          const nextChildren = ack.ch ?? emptyChildren(def.group);
          const changes = rowDiff(def.columns, before?.header, ack.row);
          const children = childrenDiff(
            groupChildren,
            before?.children,
            nextChildren,
          );
          if (Object.keys(changes).length === 0 && Object.keys(children).length === 0) {
            continue;
          }
          audits.push(
            entityAudit({
              group: def.group,
              entity: def.entity,
              entityId: id,
              entityLabel: labelOf(def.entity, ack.row),
              operation: before === undefined ? "insert" : "update",
              seq: ack.seq,
              changes,
              children,
            }),
          );
          continue;
        }

        const before = localRows.get(def.entity)?.get(id);
        if (!forceApplies(def, before, ack.row, frame.clock)) continue;
        const changes = rowDiff(def.columns, before, ack.row);
        if (Object.keys(changes).length === 0) continue;
        audits.push(
          entityAudit({
            group: def.group,
            entity: def.entity,
            entityId: id,
            entityLabel: labelOf(def.entity, ack.row),
            operation: before === undefined ? "insert" : "update",
            seq: ack.seq,
            changes,
          }),
        );
      }
    }

    if (deps.audit !== undefined && audits.length > 0) {
      statements.push(...(yield* deps.audit(audits)));
    }

    yield* deps.execute(statements, `${deps.group} push`);
    return { pushed, stale, written, appliedJournal: foldedProducts(frames, appliedIndexes) };
  });
}

/**
 * Whether the server's row from a `stale` ack will actually overwrite the local
 * one. Mirrors the SQL guard in `forceUpsertStatement`: an authority rank wins
 * first; otherwise the local clock may not have moved past the clock sent.
 */
function forceApplies(
  def: EntityDef,
  local: WireRow | undefined,
  incoming: WireRow,
  since: number,
): boolean {
  if (local === undefined) return true;
  if (def.authority !== undefined) {
    const incomingRank = Number(incoming[def.authority]);
    const localRank = Number(local[def.authority]);
    if (incomingRank !== localRank) return incomingRank < localRank;
  }
  const clock = def.updatedAt ?? def.pk;
  return Number(local[clock]) <= since;
}

/** Pushes every row/record this device owes the server, batch by batch (§4.6). */
export function push(deps: PushDeps): Effect.Effect<PushOutcome, SyncError> {
  return Effect.gen(function* () {
    let pushed = 0;
    let stale = 0;
    let sent = 0;
    const written: number[] = [];
    const appliedJournal = new Set<string>();
    // One denominator for the whole push, so the bar advances instead of jumping.
    const expected = deps.expected ?? (yield* countUnsynced(deps.db, deps.group, deps.productId));
    deps.onProgress?.({ entity: null, done: 0, total: expected, bytes: sent });

    const maxPasses = deps.maxPasses ?? PASS_LIMIT;
    /** Lines the server refused, for the log and the group's summary. */
    const rejected: PushRejection[] = [];
    /**
     * Refused rows, by `entity` + id, for the rest of this call.
     *
     * A refused row stays dirty (the server really does not have it), so the next
     * pass would read it again and learn the same thing with another request. This
     * set is what makes the repair bounded: within one push a row is offered once.
     */
    const refused = new Set<string>();
    /** True when a read found nothing left — the only clean way out of the loop. */
    let drained = false;
    for (let pass = 0; pass < maxPasses; pass++) {
      const batch = yield* readBatch(deps.db, deps.group, deps.productId);
      if (batch.frames.length === 0) {
        drained = true;
        break;
      }

      // Everything this pass can still offer. A row this call already knows the
      // server refuses is left for the next run, not asked about again.
      const offered: number[] = [];
      for (let index = 0; index < batch.frames.length; index += 1) {
        const frame = batch.frames[index]!;
        if (!refused.has(`${frame.entity}\u0000${frame.id}`)) offered.push(index);
      }
      if (offered.length === 0) break;

      deps.onProgress?.({ entity: null, done: pushed, total: Math.max(expected, pushed), bytes: sent });
      const post = yield* postRepairing(
        deps,
        offered.map((index) => batch.frames[index]!),
        offered.map((index) => batch.labels[index] ?? null),
      );
      for (const rejection of post.rejected) {
        refused.add(`${rejection.entity}\u0000${rejection.id}`);
        rejected.push(rejection);
      }
      // Counted once the ack lands: a retried batch did go out twice, but the
      // wire counter exists to show the work, not to bill it.
      sent += batch.bytes;
      if (post.frames.length === 0) {
        // Every line in this batch was refused. Nothing was accepted and nothing
        // is claimed sent; the rows stay dirty, which is what `remaining` counts.
        break;
      }
      if (post.acks.acks.length === 0) {
        // A batch with no ack would be re-sent forever; the batch was accepted
        // by nobody, so surface it rather than spinning.
        return yield* Effect.fail(
          new SyncError({
            message: "Server tidak mengonfirmasi data yang dikirim",
            code: "bad_frame",
          }),
        );
      }

      const applied = yield* applyAcks(deps, post.frames, post.acks.acks);
      pushed += applied.pushed;
      stale += applied.stale;
      written.push(...applied.written);
      for (const productId of applied.appliedJournal) appliedJournal.add(productId);
      // After the acks are committed: a line reports what the server decided, and
      // a batch that failed above has no decision to report.
      if (deps.onFrames !== undefined) {
        const lines: PushLogFrame[] = [];
        for (const ack of post.acks.acks) {
          const frame = post.frames[ack.i];
          if (frame === undefined) continue;
          lines.push({ entity: frame.entity, label: post.labels[ack.i] ?? null, ack: ack.s });
        }
        if (lines.length > 0) deps.onFrames(lines);
      }
      deps.onProgress?.({ entity: null, done: pushed, total: Math.max(expected, pushed), bytes: sent });

      // A local write during the push leaves more rows unsynced; loop again. If
      // the batch changed nothing at all, another pass would spin, so the next
      // iteration reads the batch and breaks on empty.
      if (post.acks.acks.length < post.frames.length) break;
    }

    // Whatever is left is counted and returned, never quietly dropped: a group
    // that still owes rows has not finished, and the screen says so.
    const remaining = drained
      ? 0
      : yield* countUnsynced(deps.db, deps.group, deps.productId);

    return {
      pushed,
      stale,
      bytes: sent,
      written,
      appliedJournal: [...appliedJournal],
      rejected,
      remaining,
    };
  });
}
