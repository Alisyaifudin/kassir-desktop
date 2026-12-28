import { Context, Data, Effect, Stream } from "effect";
import type { Binding, DbError, Statement } from "../db";
import type { ActivityAction, ActivityGroup } from "./actions";

export type { ActivityAction, ActivityGroup } from "./actions";
export {
  ACTION_GROUP,
  ACTIVITY_ACTIONS,
  ACTIVITY_ACTION_DEFS,
  ACTIVITY_GROUPS,
  actionDetailDoc,
  actionsInGroups,
} from "./actions";

export class ActivityError extends Data.TaggedError("ActivityError")<{
  message: string;
  detail: string;
}> {}

export type ActivityOutcome = "ok" | "failed";
export type ActivitySource = "ui" | "system" | "sync";

/** The logged-in user at the time an event is written. */
export type ActivityActor = { id: string; name: string; role: string };

/**
 * A write. `actor` overrides the session actor: pass `null` for a system/anon
 * event, or an object with a name but no id for a failed login attempt. Omit
 * it entirely to take whoever is logged in.
 */
export type ActivityInput = {
  action: ActivityAction;
  entity?: string | null;
  entityId?: string | null;
  entityLabel?: string | null;
  outcome?: ActivityOutcome;
  detail?: Record<string, unknown> | null;
  source?: ActivitySource;
  actor?: { id: string | null; name: string | null; role?: string | null } | null;
  at?: number;
};

/** One row as the page reads it. `action` is a plain string so an archive from
 * a newer build still renders (the renderer falls back for unknown keys). */
export type ActivityRow = {
  id: string;
  at: number;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  entityLabel: string | null;
  outcome: ActivityOutcome;
  detail: unknown | null;
  deviceId: string | null;
  source: ActivitySource;
};

export type ActivityFilter = {
  /** Free text across actor name, entity label/id, action and detail JSON. */
  search?: string;
  /** Inclusive lower bound on `activity_at`. */
  from?: number;
  /** Exclusive upper bound on `activity_at`. */
  to?: number;
  /** Actor ids; `null` selects rows written by system/sync/anonymous. */
  actors?: Array<string | null>;
  /** Action groups, e.g. `["record", "product"]`. */
  groups?: ActivityGroup[];
  /** Exact action keys, e.g. `["record.delete"]`. */
  actions?: ActivityAction[];
  outcome?: ActivityOutcome;
  source?: ActivitySource;
};

export type ActivityCursor = { at: number; id: string };

export type ActivityPage = {
  rows: ActivityRow[];
  /** Rows matching the filter, ignoring the cursor. */
  total: number;
  /** Cursor for the next page, or null when this is the last one. */
  next: ActivityCursor | null;
};

export type ActivityArchiveRow = {
  archiveId: string;
  archivedAt: number;
  fromAt: number | null;
  toAt: number | null;
  rowCount: number;
  path: string;
  bytes: number | null;
  sha256: string | null;
};

export type ActivityArchiveResult =
  | { type: "empty" }
  | { type: "cancelled" }
  | { type: "archived"; archive: ActivityArchiveRow };

export class ActivityService extends Context.Tag("ActivityService")<
  ActivityService,
  {
    /** Mirrors the auth session; AuthLive calls it on hydrate and on change. */
    setActor: (user: ActivityActor | null) => Effect.Effect<void>;
    /** The session actor currently stamped on new events (null when signed out). */
    getActor: () => Effect.Effect<ActivityActor | null>;
    /**
     * The INSERT statement(s) for one event, empty while suppressed. Hand it
     * to `db.transaction([...statements, ...activity.prepare(event)])` or use
     * `tx` / `execute` below, which do both and bump `changes` after commit.
     */
    prepare: (input: ActivityInput) => Effect.Effect<Statement[]>;
    /** Runs `statements` + the event in one transaction, then bumps `changes`. */
    tx: (statements: Statement[], input: ActivityInput) => Effect.Effect<void, DbError>;
    /** Single statement + the event in one transaction, then bumps `changes`. */
    execute: (
      query: string,
      bindings: Binding[],
      input: ActivityInput,
    ) => Effect.Effect<void, DbError>;
    /** Standalone event (when there is no other write to ride with). */
    record: (input: ActivityInput) => Effect.Effect<void, DbError>;
    /** Runs `effect` with event recording suppressed (batch imports). */
    suppress: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
    /**
     * One page of rows, newest first. Either keyset (`cursor`) or numbered
     * (`offset`) pagination: `offset` is only read when `cursor` is absent — the
     * card feed appends by cursor, the desktop table pages by offset. `next` is
     * always the keyset cursor after the last row on the page.
     */
    query: (
      filter?: ActivityFilter,
      options?: { cursor?: ActivityCursor | null; limit?: number; offset?: number },
    ) => Effect.Effect<ActivityPage, ActivityError>;
    archives: () => Effect.Effect<ActivityArchiveRow[], ActivityError>;
    /**
     * Archives every row with `activity_at <= throughAt` into a SQLite file,
     * then deletes them and records the archive in the ledger (+ one
     * `activity.archive` event). `empty` when there is nothing to archive,
     * `cancelled` when the save dialog was dismissed.
     */
    archive: (input: { throughAt: number }) => Effect.Effect<ActivityArchiveResult, ActivityError>;
    /** Bumps after every committed activity write or archive; for live pages. */
    changes: Stream.Stream<number, ActivityError>;
  }
>() {}
