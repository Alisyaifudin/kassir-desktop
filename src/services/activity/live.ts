import { Effect, FiberRef, Layer, SubscriptionRef } from "effect";
import { version } from "~/lib/constants";
import { saveActivityArchive } from "~/lib/archive";
import { generateId } from "~/lib/random";
import { log } from "~/lib/log";
import {
  ActivityError,
  ActivityService,
  type ActivityActor,
  type ActivityArchiveResult,
  type ActivityArchiveRow,
  type ActivityCursor,
  type ActivityFilter,
  type ActivityInput,
  type ActivityOutcome,
  type ActivityPage,
  type ActivityRow,
  type ActivitySource,
} from ".";
import { actionsInGroups, type ActivityGroup } from "./actions";
import { DatabaseService, type Binding, type DbError, type Statement } from "../db";
import { StoreService } from "../store";

const COLUMNS =
  "activity_id, activity_at, actor_id, actor_name, actor_role, action, entity, entity_id, entity_label, outcome, detail, device_id, source";

const INSERT_SQL = `INSERT INTO activity (${COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`;

/** Same key `SyncLive` mints; whichever service gets there first owns the id. */
const DEVICE_ID_KEY = "sync.device_id";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

type ActivityDbRow = {
  activity_id: string;
  activity_at: number;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  entity_label: string | null;
  outcome: string;
  detail: string | null;
  device_id: string | null;
  source: string;
};

function toActivityError(error: DbError): ActivityError {
  return new ActivityError({ message: error.message, detail: error.detail });
}

function parseDetail(value: string | null): unknown | null {
  if (value === null) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function rowToActivity(row: ActivityDbRow): ActivityRow {
  return {
    id: row.activity_id,
    at: Number(row.activity_at),
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    entityLabel: row.entity_label,
    outcome: (row.outcome === "failed" ? "failed" : "ok") as ActivityOutcome,
    detail: parseDetail(row.detail),
    deviceId: row.device_id,
    source: (row.source === "system" || row.source === "sync" ? row.source : "ui") as ActivitySource,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Local calendar date as `YYYY-MM-DD`, safe in a Windows file name. */
function dateStamp(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

type Where = { clauses: string[]; bindings: Binding[] };

/** SQL `WHERE` body + bindings for a filter. Placeholders are numbered once. */
function buildWhere(filter: ActivityFilter): Where {
  const clauses: string[] = [];
  const bindings: Binding[] = [];
  const bind = (value: Binding) => {
    bindings.push(value);
    return `$${bindings.length}`;
  };

  if (filter.search !== undefined && filter.search.trim() !== "") {
    const pattern = bind(`%${escapeLike(filter.search.trim().toLowerCase())}%`);
    clauses.push(
      `(LOWER(COALESCE(actor_name, '')) LIKE ${pattern} ESCAPE '\\'` +
        ` OR LOWER(COALESCE(entity_label, '')) LIKE ${pattern} ESCAPE '\\'` +
        ` OR LOWER(COALESCE(entity_id, '')) LIKE ${pattern} ESCAPE '\\'` +
        ` OR LOWER(action) LIKE ${pattern} ESCAPE '\\'` +
        ` OR LOWER(COALESCE(detail, '')) LIKE ${pattern} ESCAPE '\\')`,
    );
  }
  if (filter.from !== undefined) clauses.push(`activity_at >= ${bind(filter.from)}`);
  if (filter.to !== undefined) clauses.push(`activity_at < ${bind(filter.to)}`);

  if (filter.actors !== undefined && filter.actors.length > 0) {
    const parts: string[] = [];
    for (const actor of filter.actors) {
      if (actor === null) parts.push("actor_id IS NULL");
      else parts.push(`actor_id = ${bind(actor)}`);
    }
    clauses.push(`(${parts.join(" OR ")})`);
  }

  const actionSet = new Set<string>();
  for (const action of filter.actions ?? []) actionSet.add(action);
  for (const group of filter.groups ?? []) {
    for (const action of actionsInGroups([group as ActivityGroup])) actionSet.add(action);
  }
  if (actionSet.size > 0) {
    const parts = [...actionSet].map((action) => bind(action));
    clauses.push(`action IN (${parts.join(", ")})`);
  }

  if (filter.outcome !== undefined) clauses.push(`outcome = ${bind(filter.outcome)}`);
  if (filter.source !== undefined) clauses.push(`source = ${bind(filter.source)}`);

  return { clauses, bindings };
}

function whereSql(where: Where): string {
  return where.clauses.length === 0 ? "" : `WHERE ${where.clauses.join(" AND ")}`;
}

export const ActivityLive = Layer.effect(
  ActivityService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const store = yield* StoreService;

    // The session actor AuthLive mirrors into this service. A plain Ref is
    // enough: the value has to survive `Effect.runPromise` boundaries, which a
    // fiber-local would not.
    const actorRef = yield* SubscriptionRef.make<ActivityActor | null>(null);
    // Suppression lives in a FiberRef so an import can wrap its whole loop.
    const suppressedRef = FiberRef.unsafeMake(false);
    const revisionRef = yield* SubscriptionRef.make(0);

    let deviceId: string | null = null;

    /**
     * The installation id, minted on first use. A store failure is not fatal
     * for an audit row: the event still lands, just without provenance.
     */
    function ensureDeviceId(): Effect.Effect<string | null> {
      return Effect.gen(function* () {
        if (deviceId !== null) return deviceId;
        const existing = yield* store.get<string>(DEVICE_ID_KEY).pipe(
          Effect.catchAll(() => Effect.succeed("")),
        );
        if (typeof existing === "string" && existing !== "") {
          deviceId = existing;
          return deviceId;
        }
        const minted = crypto.randomUUID();
        yield* store.set(DEVICE_ID_KEY, minted).pipe(Effect.catchAll(() => Effect.void));
        deviceId = minted;
        return minted;
      });
    }

    function bump(): Effect.Effect<void> {
      return Effect.asVoid(SubscriptionRef.update(revisionRef, (value) => value + 1));
    }

    function prepare(input: ActivityInput): Effect.Effect<Statement[]> {
      return Effect.gen(function* () {
        const suppressed = yield* FiberRef.get(suppressedRef);
        if (suppressed) return [];
        const session = yield* SubscriptionRef.get(actorRef);
        const device = yield* ensureDeviceId();
        const at = input.at ?? Date.now();

        let actorId: string | null = null;
        let actorName: string | null = null;
        let actorRole: string | null = null;
        if (input.actor !== undefined) {
          actorId = input.actor?.id ?? null;
          actorName = input.actor?.name ?? null;
          actorRole = input.actor?.role ?? null;
        } else if (session !== null) {
          actorId = session.id;
          actorName = session.name;
          actorRole = session.role;
        }

        const detail = input.detail == null ? null : JSON.stringify(input.detail);
        return [
          {
            sql: INSERT_SQL,
            bindings: [
              generateId(),
              at,
              actorId,
              actorName,
              actorRole,
              input.action,
              input.entity ?? null,
              input.entityId ?? null,
              input.entityLabel ?? null,
              input.outcome ?? "ok",
              detail,
              device,
              input.source ?? "ui",
            ],
          },
        ];
      });
    }

    function tx(statements: Statement[], input: ActivityInput): Effect.Effect<void, DbError> {
      return Effect.gen(function* () {
        const extras = yield* prepare(input);
        yield* db.transaction([...statements, ...extras]);
        if (extras.length > 0) yield* bump();
      });
    }

    function query(
      filter: ActivityFilter = {},
      options: { cursor?: ActivityCursor | null; limit?: number; offset?: number } = {},
    ): Effect.Effect<ActivityPage, ActivityError> {
      return Effect.gen(function* () {
        const where = buildWhere(filter);
        const countRow = yield* db
          .selectMany<{ total: number }>(
            `SELECT COUNT(*) AS total FROM activity ${whereSql(where)}`,
            where.bindings,
          )
          .pipe(Effect.mapError(toActivityError));
        const total = Number(countRow[0]?.total ?? 0);

        const limit = Math.min(
          MAX_LIMIT,
          Math.max(1, Math.floor(options.limit ?? DEFAULT_LIMIT)),
        );
        const offset = Math.max(0, Math.floor(options.offset ?? 0));

        const pageClauses = [...where.clauses];
        const pageBindings = [...where.bindings];
        const cursor = options.cursor ?? null;
        if (cursor !== null) {
          const atParam = `$${pageBindings.length + 1}`;
          pageBindings.push(cursor.at);
          const idParam = `$${pageBindings.length + 1}`;
          pageBindings.push(cursor.id);
          pageClauses.push(`(activity_at < ${atParam} OR (activity_at = ${atParam} AND activity_id < ${idParam}))`);
        }
        const limitParam = `$${pageBindings.length + 1}`;
        pageBindings.push(limit + 1);
        // Cursor wins when both are passed; offset only serves numbered pages.
        const offsetSql = cursor === null && offset > 0 ? ` OFFSET ${offset}` : "";
        const wherePage = pageClauses.length === 0 ? "" : `WHERE ${pageClauses.join(" AND ")}`;

        const rows = yield* db
          .selectMany<ActivityDbRow>(
            `SELECT ${COLUMNS} FROM activity ${wherePage} ORDER BY activity_at DESC, activity_id DESC LIMIT ${limitParam}${offsetSql}`,
            pageBindings,
          )
          .pipe(Effect.mapError(toActivityError));

        const hasMore = rows.length > limit;
        const pageRows = (hasMore ? rows.slice(0, limit) : rows).map(rowToActivity);
        const last = pageRows[pageRows.length - 1];
        const next: ActivityCursor | null =
          hasMore && last !== undefined ? { at: last.at, id: last.id } : null;

        return { rows: pageRows, total, next };
      });
    }

    function archives(): Effect.Effect<ActivityArchiveRow[], ActivityError> {
      return db
        .selectMany<{
          archive_id: string;
          archived_at: number;
          from_at: number | null;
          to_at: number | null;
          row_count: number;
          path: string;
          bytes: number | null;
          sha256: string | null;
        }>(
          `SELECT archive_id, archived_at, from_at, to_at, row_count, path, bytes, sha256
           FROM activity_archive
           ORDER BY archived_at DESC, archive_id DESC`,
        )
        .pipe(
          Effect.map((rows) =>
            rows.map((row) => ({
              archiveId: row.archive_id,
              archivedAt: Number(row.archived_at),
              fromAt: row.from_at === null ? null : Number(row.from_at),
              toAt: row.to_at === null ? null : Number(row.to_at),
              rowCount: Number(row.row_count),
              path: row.path,
              bytes: row.bytes === null ? null : Number(row.bytes),
              sha256: row.sha256,
            })),
          ),
          Effect.mapError(toActivityError),
        );
    }

    function archive(input: { throughAt: number }): Effect.Effect<ActivityArchiveResult, ActivityError> {
      return Effect.gen(function* () {
        const throughAt = input.throughAt;
        const summary = yield* db
          .selectMany<{ count: number; min_at: number | null }>(
            "SELECT COUNT(*) AS count, MIN(activity_at) AS min_at FROM activity WHERE activity_at <= $1",
            [throughAt],
          )
          .pipe(Effect.mapError(toActivityError));
        const count = Number(summary[0]?.count ?? 0);
        const minRaw = summary[0]?.min_at ?? null;
        if (count === 0) return { type: "empty" } as const;
        const fromAt = minRaw === null ? null : Number(minRaw);

        const archiveId = generateId();
        const defaultName = `aktivitas-${dateStamp(fromAt ?? throughAt)}_sampai_${dateStamp(throughAt)}.sqlite`;
        const device = yield* ensureDeviceId();
        const saved = yield* saveActivityArchive({
          archiveId,
          appVersion: version,
          cutoffAt: throughAt,
          defaultName,
          deviceId: device,
        }).pipe(
          Effect.mapError(
            (error) =>
              new ActivityError({
                message: error.e.message,
                detail: String((error.e.cause as { message?: string } | undefined)?.message ?? error.e.message),
              }),
          ),
        );
        if (saved === null) return { type: "cancelled" } as const;

        const archiveRow: ActivityArchiveRow = {
          archiveId,
          archivedAt: Date.now(),
          fromAt: saved.fromAt ?? fromAt,
          toAt: saved.toAt ?? throughAt,
          rowCount: saved.count,
          path: saved.path,
          bytes: saved.bytes,
          sha256: saved.sha256,
        };
        const statements: Statement[] = [
          { sql: "DELETE FROM activity WHERE activity_at <= $1", bindings: [throughAt] },
          {
            sql: `INSERT INTO activity_archive
                    (archive_id, archived_at, from_at, to_at, row_count, path, bytes, sha256)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            bindings: [
              archiveRow.archiveId,
              archiveRow.archivedAt,
              archiveRow.fromAt,
              archiveRow.toAt,
              archiveRow.rowCount,
              archiveRow.path,
              archiveRow.bytes,
              archiveRow.sha256,
            ],
          },
        ];
        yield* tx(statements, {
          action: "activity.archive",
          entity: "activity_archive",
          entityId: archiveId,
          entityLabel: defaultName,
          // Never at or below the cutoff, so the receipt cannot archive itself.
          at: Math.max(Date.now(), throughAt + 1),
          detail: {
            from: archiveRow.fromAt,
            to: archiveRow.toAt,
            count: archiveRow.rowCount,
            path: archiveRow.path,
            bytes: archiveRow.bytes,
            sha256: archiveRow.sha256,
          },
        }).pipe(
          Effect.mapError((error) => {
            log.error(`activity: arsip tersimpan tetapi gagal dicatat: ${error.detail}`);
            return new ActivityError({ message: error.message, detail: error.detail });
          }),
        );

        return { type: "archived", archive: archiveRow } as const;
      });
    }

    return {
      setActor: (user) => Effect.asVoid(SubscriptionRef.set(actorRef, user)),
      getActor: () => SubscriptionRef.get(actorRef),
      prepare,
      tx,
      execute: (querySql, bindings, input) => tx([{ sql: querySql, bindings }], input),
      record: (input) =>
        Effect.gen(function* () {
          const statements = yield* prepare(input);
          const statement = statements[0];
          if (statement === undefined) return;
          yield* db.execute(statement.sql, statement.bindings ?? []);
          yield* bump();
        }),
      suppress: (effect) => Effect.locally(effect, suppressedRef, true),
      query,
      archives,
      archive,
      changes: revisionRef.changes,
    };
  }),
);
