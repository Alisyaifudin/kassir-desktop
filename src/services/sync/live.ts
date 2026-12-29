/**
 * The sync service: one fiber that owns pull → push → pull per group
 * (`SYNC-V2.md` §9).
 *
 * Everything that decides *what* happens lives in `pull.ts`/`push.ts`/`merge.ts`
 * so those can be tested against a fake transport. This file is the wiring: the
 * group cycle, the persisted bookmarks and parks, the progress ref the screen
 * paints, and the refresh call that makes a merged row visible to the running app.
 *
 * ## Groups
 *
 * A group is a pair of endpoints plus its own tables and its own bookmark. The
 * ten groups are visited in `SYNC_GROUPS` order, one cycle at a time: a group
 * has exactly one bookmark, so two cycles over it would interleave pages and acks
 * over the same cursor (§9.11). A trigger that arrives while a run is going does
 * not start a second cycle — it sets a "run again" flag and the run loops once
 * more when it finishes.
 *
 * ## The only state this service keeps
 *
 * One integer per group — its bookmark, the highest `seq` durably stored — plus
 * the parked money rows still waiting for their pocket (§7.5). Both live in
 * SQLite, and both are written **in the same transaction** as the page they
 * describe (§9.4.1), so a crash re-fetches a page rather than skipping one.
 *
 * ## Why the domain services are refreshed here
 *
 * Each domain service hydrates its own `SubscriptionRef` and patches it from its
 * own write paths. A row that arrives from the server is written by this service,
 * so without a refresh the screen would keep showing yesterday's data until the
 * app restarts.
 *
 * ## Cancellation
 *
 * A run is a background task: `start` forks it as a daemon, so leaving the screen
 * that started it does not stop it. `cancel` goes through the fiber, and the
 * streaming commands stop their socket in Rust (`sync_cancel`), so the HTTP
 * request really stops rather than draining in the background.
 */
import { Effect, Fiber, Layer, Ref, Stream, SubscriptionRef } from "effect";
import { log } from "~/lib/log";
import { DatabaseService } from "../db";
import { ActivityService, type ActivityInput } from "../activity";
import type { Statement } from "../db";
import { CategoryService } from "../category";
import { ComboService } from "../combo";
import { CustomerService } from "../customer";
import { ExtraService } from "../extra";
import { MethodService } from "../method";
import { MoneyService } from "../money";
import { ProductService } from "../product";
import { RecordService } from "../record";
import { ReportService } from "../report";
import { SocialService } from "../social";
import { StoreService } from "../store";
import { SupplierService } from "../supplier";
import {
  SYNC_CONFIG_DEFAULT,
  SYNC_GROUPS,
  SYNC_IDLE,
  SYNC_LOG_LIMIT,
  SyncError,
  SyncService,
  LIVE_IDLE,
  downloadedOf,
  idleTransfer,
  normalizeLive,
  type GroupReport,
  type GroupState,
  type GroupTransfer,
  type SyncCheckInput,
  type SyncConfig,
  type SyncConfigPatch,
  type SyncGroup,
  type SyncHealth,
  type SyncLogEntry,
  type LiveState,
  type LiveStatus,
  type SyncMode,
  type SyncReport,
  type SyncStart,
  type SyncState,
  type SyncStatus,
  type TokenMigrationStatus,
  type TokenStorage,
  type TransferSide,
} from ".";
import { labelOf } from "./label";
import type { SyncAuditRecorder } from "./audit";
import { validateBaseUrl } from "./base-url";
import {
  mergePage,
  stockFoldStatements,
  type MergeExecutor,
  type ParkedMoney,
  type PullChange,
  type PullPage,
} from "./merge";
import { countImageBlobs, fetchImageBlobs, uploadImageBlobs, type BlobTick } from "./blob";
import { countComboCoverBlobs, fetchComboCoverBlobs, uploadComboCoverBlobs } from "./combo-cover";
import { syncOneProduct } from "./one-product";
import { pullPageWithRetry, toSyncError } from "./pull";
import { countUnsynced, push } from "./push";
import { GROUPS, type WireRow } from "./schema";
import {
  bookmarkStatement,
  forgetUploadedBlobsStatement,
  forgetUploadedComboCoversStatement,
  markAllUnsyncedStatements,
} from "./sql";
import { SyncLiveTransportService } from "./live-transport";
import { SyncTransportService, type Endpoint } from "./transport";
import { SyncTriggerService } from "./trigger";
import { SyncTokenVaultService, type TokenSource, type VaultStatus } from "./vault";

/**
 * A group's bookmark (§2.2). One row per group — never one per table — and the
 * only thing that says how far this device has durably got in that group.
 *
 * The row lives in SQLite so it commits with the page it describes. The
 * `store.json` key below is the pre-table location and is read once, to migrate.
 */
function legacyBookmarkKey(group: SyncGroup): string {
  return `sync.${group}.bookmark`;
}

/** Money rows waiting for their pocket (§7.5), as the pre-table store key. */
const LEGACY_PARKED_KEY = "sync.money.parked";

/** The device's configured server and token (not cursors, but the same store). */
const KEY_BASE_URL = "sync.base_url";
/** Legacy/opt-in plaintext token key in store.json (migration input only). */
const KEY_TOKEN = "sync.token";
/** Explicit operator opt-in to plaintext fallback when no keyring exists. */
const KEY_FALLBACK = "sync.token_plaintext_fallback";
/**
 * This installation's identity, created once and never rotated.
 *
 * It is what lets the server's request log tell two tills apart when they share a
 * sync token, and the value Settings shows when someone has to report a problem.
 */
const KEY_DEVICE_ID = "sync.device_id";

/** Opt-in live sync setting: `{ enabled: boolean }`, default off. */
const LIVE_KEY = "sync.live";

/**
 * How long a burst of local writes waits before a live-targeted cycle.
 *
 * Short enough to feel immediate, long enough that one save sequence (a product,
 * its images, its stock) leaves as one targeted push instead of three.
 */
const LIVE_DEBOUNCE_MS = 200;

/**
 * Coalescing window for incoming server hints. A burst of `changed` frames (or
 * several rows committed together) collapses to one targeted cycle per group,
 * keeping the highest target seq; a blob-ready hint with no `s` stays untargeted
 * unless a numeric seq arrived in the same window.
 */
const LIVE_HINT_DEBOUNCE_MS = 100;

/**
 * How often a running state may be painted.
 *
 * Four paints a second is faster than a cashier can read and slow enough that a
 * long pull is tens of renders instead of thousands. Transitions are never
 * coalesced — see `publishNow`.
 */
const PAINT_INTERVAL_MS = 150;

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** A store value that is not the shape we expect is treated as absent. */
function parkedFrom(value: unknown): ParkedMoney[] {
  if (!Array.isArray(value)) return [];
  const out: ParkedMoney[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const candidate = item as { seq?: unknown; row?: unknown };
    const seq = numeric(candidate.seq);
    if (seq === null || typeof candidate.row !== "object" || candidate.row === null) continue;
    out.push({ seq, row: candidate.row as WireRow });
  }
  return out;
}

/** A group's cycle, in the order it runs (§9.2). */
type Stage = "pull" | "push" | "settle";

/**
 * What one unit of the bar's plan is worth, in the only currency that matters
 * here: how long the operator waits.
 *
 * A fixed share per phase was the old shape — pull 60%, push 35%, settle 5% — and
 * it was wrong at both ends. An incremental run is *all* push: three changes
 * arrive in one page and then nine hundred rows go up, so the bar jumped straight
 * to 60% at the phase boundary and spent the rest of the run crawling through the
 * half of the bar that was left. A first sync is the opposite (all pull) and the
 * same 60% covered what was in fact the whole job.
 *
 * So the shares are now decided by what each phase owes, counted before it starts.
 * The numbers below only have to be right *relative to each other*: a row is a
 * row in both directions, one image file is a few hundred kilobytes over HTTPS
 * and lands near fifty rows' worth of waiting, and the closing pull is one empty
 * round trip.
 */
const PLAN_UNITS = { row: 1, image: 50, settle: 5 } as const;

/**
 * The least share of the bar the closing pull may hold, as a fraction.
 *
 * It is one empty round trip most of the time, so a fixed five units is honest
 * weight — but five units out of a hundred thousand rounds to nothing, which put
 * the bar at 100% *before* the closing pull started and left it there, saying
 * "downloading", for however long that pull took. A visible slice is the price of
 * a bar that never claims to be finished while a phase is still running.
 */
const SETTLE_SHARE = 0.015;

/** One phase's slice of the whole bar, as fractions of it. */
type Slice = { from: number; to: number };

/** How the cycle's single bar is divided, and what each division is worth. */
type CyclePlan = { slices: Record<Stage, Slice>; units: Record<Stage, number> };

/**
 * Divides the cycle's one bar between its phases in proportion to the work each
 * one owes.
 *
 * Pure, and called once per cycle: a plan re-fitted while it runs is a bar that
 * stutters, and the caller clamps progress upward anyway, so re-planning could
 * only ever stall it.
 */
function planCycle(input: {
  pullChanges: number;
  pushRows: number;
  images: { up: number; down: number };
}): CyclePlan {
  const units: Record<Stage, number> = {
    pull:
      Math.max(0, input.pullChanges) * PLAN_UNITS.row +
      Math.max(0, input.images.down) * PLAN_UNITS.image,
    push:
      Math.max(0, input.pushRows) * PLAN_UNITS.row +
      Math.max(0, input.images.up) * PLAN_UNITS.image,
    settle: 0,
  };
  // The closing pull's slice, sized against the work the other two phases owe (see
  // `SETTLE_SHARE`): a visible share of the bar, never a rounding error.
  units.settle = Math.max(PLAN_UNITS.settle, Math.ceil((units.pull + units.push) * SETTLE_SHARE));
  const total = units.pull + units.push + units.settle;
  const at = (value: number): number => value / total;
  return {
    units,
    slices: {
      pull: { from: 0, to: at(units.pull) },
      push: { from: at(units.pull), to: at(units.pull + units.push) },
      settle: { from: at(units.pull + units.push), to: 1 },
    },
  };
}

/** Places a phase-local fraction (0…1) inside its slice of the cycle's bar. */
function place(slice: Slice, fraction: number): number {
  const clamped = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return slice.from + (slice.to - slice.from) * clamped;
}

/**
 * One direction's counter for a pass that is running: what has crossed, and where
 * that pass will end.
 *
 * `remaining` is the bytes the pass still owes **and knows about** — a file pass
 * sums its manifest sizes before the first request, so it can say where it will
 * end; a row pass cannot, and passes `0` rather than inventing a denominator from
 * the average size of the rows that happen to have arrived. That distinction is
 * the whole point: an estimate built from the rows seen so far *rises* as bigger
 * rows turn up and can never be corrected downwards once painted, which read as a
 * total that grew the longer the sync ran.
 */
function side(bytes: number, remaining: number): TransferSide {
  return remaining > 0 ? { bytes, total: bytes + remaining } : { bytes, total: null };
}

/**
 * One direction of a byte counter, never allowed to go backwards.
 *
 * `bytes` is a sum, so it only grows; a `total` that is no longer known is `null`
 * — "nothing left to size", which is what the screen reads as a bare byte count.
 * The total is never clamped upward: it means "where the running pass ends", and
 * a pass that ends closer than the last one was honest to say has simply finished.
 */
function monotoneSide(previous: TransferSide, next: TransferSide): TransferSide {
  const bytes = Math.max(previous.bytes, next.bytes);
  return { bytes, total: next.total === null ? null : Math.max(bytes, next.total) };
}

/**
 * A page without the entries whose `seq` is in `drop`.
 *
 * Pure, and used for exactly one thing: the closing pull dropping the entries this
 * device's own push created (§9.2 — "the final pull may return the rows/records
 * this client just pushed, as `noop` lines"). Filtering *before* the merge is what
 * makes those pages cost nothing: the merge, the stock fold and the service
 * refresh all key off what is left of the page.
 */
function withoutSeqs(page: PullPage, drop: ReadonlySet<number>): PullPage {
  return {
    changes: page.changes.filter((change) => !drop.has(change.seq)),
    aggregates: page.aggregates.filter((aggregate) => !drop.has(aggregate.seq)),
    deletions: page.deletions.filter((deletion) => !drop.has(deletion.seq)),
  };
}

/** A zeroed report for a group a targeted live cycle did not visit. */
function emptyGroupReport(): GroupReport {
  return {
    bookmark: 0,
    pulled: 0,
    noop: 0,
    pushed: 0,
    remaining: 0,
    stale: 0,
    rejected: 0,
    pending: 0,
    orphans: 0,
    imagesUp: 0,
    imagesDown: 0,
    imagesAdopted: 0,
    imagesOwed: 0,
  };
}

function isSyncGroup(value: string): value is SyncGroup {
  return (SYNC_GROUPS as readonly string[]).includes(value);
}

/** One requested pass through the sync loop: all groups, or a targeted subset. */
type QueuedRun = {
  mode: SyncMode;
  full: boolean;
  /** Per-group hint target (`s`); `null` means only pull until no more pages. */
  targets: Map<SyncGroup, number | null>;
  /** True only for an explicit user action (the Sync page), never auto/live. */
  manual: boolean;
};

type SyncGate = { running: boolean; queued: QueuedRun | null };

/** Keep the higher hint seq; `null` means the group is pulled normally. */
function maxSeq(left: number | null, right: number | null): number | null {
  if (left === null) return right;
  if (right === null) return left;
  return Math.max(left, right);
}

function mergeQueued(current: QueuedRun | null, next: QueuedRun): QueuedRun {
  if (current === null) return next;
  if (current.full) return next.manual ? { ...current, manual: true } : current;
  if (next.full) return next;
  const targets = new Map(current.targets);
  for (const [group, seq] of next.targets) {
    targets.set(group, maxSeq(targets.get(group) ?? null, seq));
  }
  return { mode: "sync", full: false, targets, manual: current.manual || next.manual };
}

function requestOf(
  mode: SyncMode,
  groups?: ReadonlyMap<SyncGroup, number | null>,
  manual = false,
): QueuedRun {
  if (mode === "reset" || groups === undefined) {
    return { mode, full: true, targets: new Map(), manual };
  }
  const targets = new Map<SyncGroup, number | null>();
  // Canonical order matters for cross-group dependencies (product before combo,
  // record before report), so the map is rebuilt in SYNC_GROUPS order.
  for (const group of SYNC_GROUPS) {
    if (groups.has(group)) targets.set(group, groups.get(group) ?? null);
  }
  return { mode: "sync", full: false, targets, manual };
}

export const SyncLive = Layer.effect(
  SyncService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const store = yield* StoreService;
    const vault = yield* SyncTokenVaultService;
    const transport = yield* SyncTransportService;
    // The bus the domain services announce local writes on. A dependency rather
    // than an optional read: the live trigger path is useless without it, so a
    // missing bus should fail the build instead of silently disabling a feature.
    const money = yield* MoneyService;
    const customer = yield* CustomerService;
    const supplier = yield* SupplierService;
    const method = yield* MethodService;
    const social = yield* SocialService;
    const extra = yield* ExtraService;
    const category = yield* CategoryService;
    const combo = yield* ComboService;
    const product = yield* ProductService;
    const record = yield* RecordService;
    // The report holds no row cache either (every view is SQL over its tables),
    // but its `revision` stream is what keeps an open report page live after a
    // merged classification lands.
    const report = yield* ReportService;
    const trigger = yield* SyncTriggerService;
    const liveTransport = yield* SyncLiveTransportService;
    const activity = yield* ActivityService;

    /**
     * Turns sync audit events into activity INSERT statements. They are appended
     * to the same batch as the change, so the audit row commits with it and
     * rolls back with it.
     */
    const audit: SyncAuditRecorder = (inputs) =>
      inputs.length === 0
        ? Effect.succeed([])
        : Effect.forEach(inputs, (input) => activity.prepare(input), {
            concurrency: 1,
          }).pipe(Effect.map((prepared) => prepared.flat()));

    const stateRef = yield* SubscriptionRef.make<SyncState>(SYNC_IDLE);
    /**
     * The single-flight gate. A run outlives whoever started it, so the button,
     * the sync panel and live triggers all reach the same loop:
     * whoever wins this gate runs, everyone else queues one more pass (§9.11).
     *
     * `queued` accumulates targeted groups (and the highest hint seq per group)
     * so hints arriving during a run are not lost, and a full request always wins
     * over a targeted one.
     */
    const gate = yield* Ref.make<SyncGate>({ running: false, queued: null });
    const isBusy = Effect.map(Ref.get(gate), (current) => current.running);
    /**
     * The scoped one-product gate. Separate from the loop gate because a scoped
     * run is foreground and has no loop to consume queued hints; a full `start`
     * that arrives while it runs is refused instead of queued.
     */
    const scopedBusy = yield* Ref.make(false);
    const running = yield* Ref.make<Fiber.RuntimeFiber<SyncReport, SyncError> | null>(null);

    /** Whether `GET /v2/health` has answered `protocol: 2` this session (§2.8). */
    let protocolChecked = false;

    /** The newest state, and when it was last painted — see `publish`. */
    let latest: SyncState = SYNC_IDLE;
    /**
     * Log lines added since the last paint, flushed by `paint`.
     *
     * A page appends one line per row, and each append is a copy of the ring; the
     * buffer makes a page cost one copy instead of forty. It also keeps a line
     * from painting the state on its own — `publish` already owns that clock.
     */
    let pendingLogs: SyncLogEntry[] = [];
    let paintedAt = 0;
    let paintTimer: ReturnType<typeof setTimeout> | null = null;

    function paint(): void {
      if (paintTimer !== null) {
        clearTimeout(paintTimer);
        paintTimer = null;
      }
      if (pendingLogs.length > 0) {
        const all = latest.logs.concat(pendingLogs);
        // The ring is trimmed here and nowhere else: one bound, one place, so a
        // second caller cannot grow the list past what a publish can afford.
        const overflow = Math.max(0, all.length - SYNC_LOG_LIMIT);
        latest = {
          ...latest,
          logs: overflow === 0 ? all : all.slice(overflow),
          logsDropped: latest.logsDropped + overflow,
        };
        pendingLogs = [];
      }
      paintedAt = Date.now();
      Effect.runSync(SubscriptionRef.set(stateRef, latest));
    }

    /** Publishes progress, coalesced to one paint per `PAINT_INTERVAL_MS`. */
    function publish(): void {
      const since = Date.now() - paintedAt;
      if (since >= PAINT_INTERVAL_MS) {
        paint();
        return;
      }
      if (paintTimer === null) paintTimer = setTimeout(paint, PAINT_INTERVAL_MS - since);
    }

    /** Publishes a transition immediately — a delayed phase change is a lie. */
    function publishNow(next: SyncState): void {
      latest = next;
      paint();
    }

    /**
     * Replaces one group's slice of `latest`, leaving the other groups alone.
     *
     * `progress` is clamped upward: a bar that can shrink is a bar that runs
     * backwards, and no phase boundary — let alone a page of a growing backlog —
     * should ever take it back. The byte counters get the same treatment through
     * `monotoneSide`, because their totals are projections. Everything else is a
     * plain replacement, so the caption and phase still change freely.
     */
    function setGroup(group: SyncGroup, fields: Partial<GroupState>): void {
      latest = {
        ...latest,
        groups: latest.groups.map((entry) => {
          if (entry.group !== group) return entry;
          const next = { ...entry, ...fields };
          if (fields.progress !== undefined && fields.progress !== null) {
            next.progress = Math.max(entry.progress ?? 0, fields.progress);
          }
          if (fields.transfer !== undefined) {
            next.transfer = {
              down: monotoneSide(entry.transfer.down, fields.transfer.down),
              up: monotoneSide(entry.transfer.up, fields.transfer.up),
            };
          }
          return next;
        }),
      };
    }

    /** A group's progress tick (coalesced). */
    function publishGroup(group: SyncGroup, fields: Partial<GroupState>): void {
      setGroup(group, fields);
      publish();
    }

    /** A group's phase change (immediate). */
    function publishGroupNow(group: SyncGroup, fields: Partial<GroupState>): void {
      setGroup(group, fields);
      publishNow(latest);
    }

    /**
     * Adds lines to the run's detail log.
     *
     * Never `publishNow`: a line is not a transition, and forty paints of the whole
     * state per page is how a log makes a sync slower than the sync it describes.
     * The lines land on the next paint, which is also what makes a page's arrival
     * and the lines describing it visible in the same frame.
     */
    function pushLog(entries: readonly SyncLogEntry[]): void {
      if (entries.length === 0) return;
      pendingLogs.push(...entries);
      publish();
    }

    /** Reads a store key, treating "absent" as the default. */
    function read<T>(key: string, fallback: T): Effect.Effect<T> {
      return store.get<T>(key).pipe(
        // "Absent" is the normal first-run path; a storage failure is not — it
        // silently reverts config, device id and live state, so it is
        // recorded even though the fallback still applies.
        Effect.tapErrorTag("StoreError", (error) =>
          Effect.sync(() => log.error(`sync: gagal membaca ${key} dari store: ${error.message}`)),
        ),
        Effect.orElseSucceed(() => fallback),
      );
    }

    function write(key: string, value: unknown): Effect.Effect<void, SyncError> {
      return store
        .set(key, value)
        .pipe(Effect.mapError((error) => new SyncError({ message: error.message })));
    }

    /** Best-effort audit row: a logging failure must not undo the write it describes. */
    function recordActivity(input: ActivityInput): Effect.Effect<void> {
      return activity.record(input).pipe(
        Effect.catchAll((error) =>
          Effect.sync(() => log.error(`sync: gagal mencatat aktivitas: ${error.message}`)),
        ),
      );
    }

    /**
     * A group's bookmark, from SQLite (§9.4.1).
     *
     * A database that predates the bookmark table has no row yet; its value lives
     * in `store.json` under `sync.<group>.bookmark`. That value is read once and
     * written into the table, so the next merge commits it with its page and the
     * legacy key is never consulted again. A reset writes the table directly, so
     * it cannot be undone by a stale store key.
     */
    function readBookmark(group: SyncGroup): Effect.Effect<number, SyncError> {
      return Effect.gen(function* () {
        const rows = yield* db
          .selectMany<{ seq: number }>("SELECT seq FROM sync_bookmark WHERE group_name = $1", [
            group,
          ])
          .pipe(
            Effect.mapError(
              (error) =>
                new SyncError({ message: `Gagal membaca posisi sinkronisasi: ${error.message}` }),
            ),
          );
        const stored = rows[0]?.seq;
        if (stored !== undefined) return stored;

        const legacy = numeric(yield* read<unknown>(legacyBookmarkKey(group), 0)) ?? 0;
        if (legacy > 0) {
          const statement = bookmarkStatement(group, legacy);
          yield* db.execute(statement.sql, statement.bindings ?? []).pipe(
            Effect.tapErrorTag("DbError", (error) =>
              Effect.sync(() =>
                log.error(`sync: gagal memindahkan bookmark legacy ${group}: ${error.detail}`),
              ),
            ),
            Effect.orElseSucceed(() => undefined),
          );
        }
        return legacy;
      });
    }

    /** True once this device has a durable bookmark row for the group. */
    function hasBookmarkRow(group: SyncGroup): Effect.Effect<boolean> {
      return db
        .selectMany<{ seq: number }>("SELECT seq FROM sync_bookmark WHERE group_name = $1", [group])
        .pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.tapErrorTag("DbError", (error) =>
            Effect.sync(() =>
              log.error(`sync: gagal memeriksa baris bookmark ${group}: ${error.detail}`),
            ),
          ),
          Effect.orElseSucceed(() => false),
        );
    }

    /**
     * The parked money rows (§7.5).
     *
     * The table is authoritative once a bookmark row exists — it is written with
     * the page that parked the rows. Before that, the pre-table `store.json` list
     * is read and will be migrated by the first merge.
     */
    function readParked(group: SyncGroup): Effect.Effect<ParkedMoney[]> {
      return Effect.gen(function* () {
        if (group !== "money") return [];
        const durable = yield* hasBookmarkRow(group);
        const rows = yield* db
          .selectMany<{ seq: number; row_json: string }>(
            "SELECT seq, row_json FROM sync_parked_money ORDER BY money_id",
          )
          .pipe(
            // An empty list here reads as "parked money drained" — real ledger
            // rows would vanish from the panel with no trace, so the failure is
            // recorded even though the legacy path still applies.
            Effect.tapErrorTag("DbError", (error) =>
              Effect.sync(() =>
                log.error(`sync: gagal membaca uang tertahan: ${error.detail}`),
              ),
            ),
            Effect.orElseSucceed(() => []),
          );
        if (durable) {
          const out: ParkedMoney[] = [];
          for (const row of rows) {
            try {
              out.push({ seq: row.seq, row: JSON.parse(row.row_json) as WireRow });
            } catch (cause) {
              // A corrupt row is dropped; the page that parked it is re-pulled
              // only if the bookmark never advanced past it.
              log.error(new Error(`sync: baris uang tertahan rusak (seq ${row.seq}): ${String(cause)}`));
            }
          }
          return out;
        }
        const legacy = yield* read<unknown>(LEGACY_PARKED_KEY, []);
        return parkedFrom(legacy);
      });
    }

    /**
     * Re-reads the service that owns this group's tables, so the screen shows the
     * merged rows. A refresh is a convenience for the running UI; the merge itself
     * is on disk and correct, so failing the whole sync over it would be worse.
     */
    function refreshGroup(group: SyncGroup): Effect.Effect<void> {
      // The product group is the one group with two services behind it: the
      // catalogue ref and the category ref cache different tables of the same
      // bookmark, so a merged page has to reach both.
      const refresh: Effect.Effect<void, unknown> =
        group === "money"
          ? money.refresh()
          : group === "customer"
            ? customer.refresh()
            : group === "supplier"
              ? supplier.refresh()
              : group === "method"
                ? method.refresh()
                : group === "social"
                  ? social.refresh()
                  : group === "extra"
                    ? extra.refresh()
                    : group === "product"
                      ? Effect.all([product.refresh(), category.refresh()], { discard: true })
                      : group === "combo"
                        ? combo.refresh()
                        : group === "record"
                          ? record.refresh()
                          : report.refresh();
      return refresh.pipe(
        Effect.asVoid,
        Effect.catchAllCause((cause) =>
          Effect.sync(() =>
            log.error(new Error(`sync: refresh ${group} failed: ${String(cause)}`)),
          ),
        ),
      );
    }

    /**
     * The installation id, minted on first use.
     *
     * Failing to persist it would not fail the sync: an unattributable request is
     * worse than a missing one, but it is not worse than not syncing at all.
     */
    function deviceId(): Effect.Effect<string> {
      return Effect.gen(function* () {
        const stored = yield* read<unknown>(KEY_DEVICE_ID, "");
        if (typeof stored === "string" && stored !== "") return stored;
        const minted = crypto.randomUUID();
        yield* write(KEY_DEVICE_ID, minted).pipe(
          Effect.tapErrorTag("SyncError", (error) =>
            Effect.sync(() => log.error(`sync: gagal menyimpan device id: ${error.message}`)),
          ),
          Effect.orElseSucceed(() => undefined),
        );
        return minted;
      });
    }

    // ------------------------------------------------------------------------
    // Config and token-vault policy
    // ------------------------------------------------------------------------

    const configLock = yield* Effect.makeSemaphore(1);

    type VaultSnapshot = {
      hasToken: boolean;
      tokenStorage: TokenStorage;
      keyringAvailable: boolean;
      migrationStatus: TokenMigrationStatus;
      plaintextFallback: boolean;
      message: string | null;
    };

    let snapshot: VaultSnapshot | null = null;

    function vaultFailure(error: { message: string; code?: string }): SyncError {
      return new SyncError({ message: error.message, code: error.code });
    }

    function readStoreToken(): Effect.Effect<string | null> {
      return store.get<unknown>(KEY_TOKEN).pipe(
        Effect.map((value) =>
          typeof value === "string" && value.trim() !== "" ? value : null,
        ),
        Effect.tapErrorTag("StoreError", (error) =>
          Effect.sync(() =>
            log.error(`sync: gagal membaca token dari store: ${error.message}`),
          ),
        ),
        Effect.catchAll(() => Effect.succeed(null)),
      );
    }

    function readFallbackPolicy(): Effect.Effect<boolean> {
      return read<unknown>(KEY_FALLBACK, false).pipe(
        Effect.map((value) => value === true),
      );
    }

    function removeStoreToken(): Effect.Effect<boolean> {
      return store.remove(KEY_TOKEN).pipe(
        Effect.as(true),
        Effect.tapErrorTag("StoreError", (error) =>
          Effect.sync(() =>
            log.error(`sync: gagal menghapus token lama dari store: ${error.message}`),
          ),
        ),
        Effect.orElseSucceed(() => false),
      );
    }

    /**
     * Reconciles the OS keyring, any legacy/opt-in plaintext in store.json, and
     * the session memory. The keyring wins; migration writes and reads back the
     * keyring before scrubbing store.json. A failed migration keeps the old
     * token working and reports blocked rather than deleting it.
     */
    function reconcileVault(): Effect.Effect<VaultSnapshot, SyncError> {
      return Effect.gen(function* () {
        const storedToken = yield* readStoreToken();
        const plaintextFallback = yield* readFallbackPolicy();
        const loaded = yield* vault.load().pipe(
          Effect.catchAll((error) =>
            Effect.sync(() => {
              log.error(`sync vault: gagal memuat penyimpanan aman: ${error.message}`);
              return {
                stored: false,
                storage: "none" as TokenStorage,
                keyringAvailable: false,
                message: error.message,
              } satisfies VaultStatus;
            }),
          ),
        );

        // OS keyring entry exists: it wins. Scrub any legacy plaintext left in
        // store.json; a failed scrub stays visible and is retried later.
        if (loaded.storage === "os" && loaded.stored) {
          let migrationStatus: TokenMigrationStatus = "ok";
          let message = loaded.message;
          if (storedToken !== null) {
            const removed = yield* removeStoreToken();
            if (!removed) {
              migrationStatus = "scrub-pending";
              message =
                "Token sudah tersimpan aman, tetapi salinan lama di store.json belum dapat dihapus. Coba lagi.";
            }
          }
          return {
            hasToken: true,
            tokenStorage: "os",
            keyringAvailable: true,
            migrationStatus,
            plaintextFallback,
            message,
          } satisfies VaultSnapshot;
        }

        // Keyring unavailable (headless Linux, locked keychain, no Secret
        // Service). Keep working from memory/store, but never hide the state.
        if (!loaded.keyringAvailable) {
          if (storedToken !== null) {
            const source: TokenSource = plaintextFallback ? "plaintext-optin" : "legacy";
            const adopted = yield* vault.adopt(storedToken, source).pipe(Effect.either);
            if (adopted._tag === "Left") {
              log.error(`sync vault: gagal memakai token lama: ${adopted.left.message}`);
            }
            return {
              hasToken: true,
              tokenStorage: source,
              keyringAvailable: false,
              migrationStatus: "blocked",
              plaintextFallback,
              message: plaintextFallback
                ? "Penyimpanan aman sistem tidak tersedia. Token disimpan sebagai teks biasa di store.json karena opsi teks biasa diaktifkan."
                : "Penyimpanan aman sistem tidak tersedia. Token lama masih tersimpan sebagai teks biasa di store.json dan belum dapat dipindahkan.",
            } satisfies VaultSnapshot;
          }
          if (loaded.stored) {
            return {
              hasToken: true,
              tokenStorage: loaded.storage,
              keyringAvailable: false,
              migrationStatus: "blocked",
              plaintextFallback,
              message:
                loaded.storage === "memory"
                  ? "Penyimpanan aman sistem tidak tersedia. Token hanya berlaku sampai aplikasi ditutup."
                  : loaded.message,
            } satisfies VaultSnapshot;
          }
          return {
            hasToken: false,
            tokenStorage: "none",
            keyringAvailable: false,
            migrationStatus: "none",
            plaintextFallback,
            message:
              loaded.message ?? "Penyimpanan aman sistem tidak tersedia di perangkat ini.",
          } satisfies VaultSnapshot;
        }

        // Keyring available, no OS token. A session token adopted while the
        // keyring was unavailable can be promoted now without asking JS for it.
        if (loaded.stored && loaded.storage !== "none" && loaded.storage !== "os") {
          const promoted = yield* vault.promoteMemory().pipe(Effect.either);
          if (promoted._tag === "Right") {
            let migrationStatus: TokenMigrationStatus = "ok";
            let message: string | null = null;
            if (storedToken !== null) {
              const removed = yield* removeStoreToken();
              if (!removed) {
                migrationStatus = "scrub-pending";
                message =
                  "Token sudah tersimpan aman, tetapi salinan lama di store.json belum dapat dihapus. Coba lagi.";
              }
            }
            return {
              hasToken: true,
              tokenStorage: "os",
              keyringAvailable: true,
              migrationStatus,
              plaintextFallback,
              message,
            } satisfies VaultSnapshot;
          }
          log.error(
            `sync vault: gagal memindahkan token sesi ke penyimpanan aman: ${promoted.left.message}`,
          );
          return {
            hasToken: true,
            tokenStorage: loaded.storage,
            keyringAvailable: true,
            migrationStatus: "blocked",
            plaintextFallback,
            message:
              "Token belum dapat dipindahkan ke penyimpanan aman sistem. Salinan sementara tetap dipakai.",
          } satisfies VaultSnapshot;
        }

        // Keyring available and empty. If store.json still carries a legacy or
        // opt-in plaintext token, migrate it: write/verify keyring first, then
        // scrub only after the write succeeded.
        if (storedToken !== null) {
          const written = yield* vault.store(storedToken).pipe(Effect.either);
          if (written._tag === "Right") {
            const removed = yield* removeStoreToken();
            return {
              hasToken: true,
              tokenStorage: "os",
              keyringAvailable: true,
              migrationStatus: removed ? "ok" : "scrub-pending",
              plaintextFallback,
              message: removed
                ? null
                : "Token sudah tersimpan aman, tetapi salinan lama di store.json belum dapat dihapus. Coba lagi.",
            } satisfies VaultSnapshot;
          }
          log.error(
            `sync vault: migrasi token ke penyimpanan aman gagal: ${written.left.message}`,
          );
          const source: TokenSource = plaintextFallback ? "plaintext-optin" : "legacy";
          yield* vault.adopt(storedToken, source).pipe(Effect.either);
          return {
            hasToken: true,
            tokenStorage: source,
            keyringAvailable: loaded.keyringAvailable,
            migrationStatus: "blocked",
            plaintextFallback,
            message:
              "Token belum dapat dipindahkan ke penyimpanan aman sistem. Salinan lama tetap dipakai sementara.",
          } satisfies VaultSnapshot;
        }

        return {
          hasToken: false,
          tokenStorage: "none",
          keyringAvailable: true,
          migrationStatus: "none",
          plaintextFallback,
          message: loaded.message,
        } satisfies VaultSnapshot;
      });
    }

    function ensureSnapshot(): Effect.Effect<VaultSnapshot, SyncError> {
      return Effect.gen(function* () {
        if (snapshot !== null) return snapshot;
        const next = yield* reconcileVault();
        snapshot = next;
        return next;
      });
    }

    function readBaseUrl(): Effect.Effect<string, SyncError> {
      return Effect.gen(function* () {
        const baseUrl = yield* read<unknown>(KEY_BASE_URL, SYNC_CONFIG_DEFAULT.baseUrl);
        return typeof baseUrl === "string" ? baseUrl : SYNC_CONFIG_DEFAULT.baseUrl;
      });
    }

    function currentConfig(snap: VaultSnapshot, baseUrl: string): SyncConfig {
      return {
        baseUrl,
        hasToken: snap.hasToken,
        tokenStorage: snap.tokenStorage,
        keyringAvailable: snap.keyringAvailable,
        migrationStatus: snap.migrationStatus,
        plaintextFallback: snap.plaintextFallback,
        message: snap.message,
      };
    }

    function loadConfig(): Effect.Effect<SyncConfig, SyncError> {
      return Effect.gen(function* () {
        const snap = yield* ensureSnapshot();
        return currentConfig(snap, yield* readBaseUrl());
      });
    }

    function getConfig(): Effect.Effect<SyncConfig, SyncError> {
      return configLock.withPermits(1)(
        Effect.gen(function* () {
          yield* ensureSnapshot();
          const snap = snapshot!;
          // Retry scrub / keyring recovery whenever Settings reads the config.
          if (
            snap.migrationStatus === "scrub-pending" ||
            snap.migrationStatus === "blocked" ||
            (!snap.keyringAvailable && snap.hasToken)
          ) {
            const next = yield* reconcileVault();
            const migrated = next.hasToken && next.tokenStorage !== snap.tokenStorage;
            snapshot = next;
            if (migrated && next.hasToken) {
              const live = yield* liveEnsure();
              if (live.enabled) {
                const ready = yield* liveRuntimeReady();
                if (ready) yield* connectLive(true);
              }
            }
          }
          return currentConfig(snapshot!, yield* readBaseUrl());
        }),
      );
    }

    function writeFallbackFlag(enabled: boolean): Effect.Effect<void, SyncError> {
      return write(KEY_FALLBACK, enabled);
    }

    function restoreStoreToken(previousToken: string | null): Effect.Effect<void> {
      return Effect.gen(function* () {
        if (previousToken === null) {
          yield* store.remove(KEY_TOKEN).pipe(Effect.orElseSucceed(() => undefined));
        } else {
          yield* store
            .set(KEY_TOKEN, previousToken)
            .pipe(Effect.orElseSucceed(() => undefined));
        }
        yield* store.save().pipe(Effect.orElseSucceed(() => undefined));
      });
    }

    function persistPlaintextToken(
      token: string,
      previousToken: string | null,
    ): Effect.Effect<void, SyncError> {
      return Effect.gen(function* () {
        yield* store
          .set(KEY_TOKEN, token)
          .pipe(Effect.mapError((error) => new SyncError({ message: error.message })));
        const saved = yield* store.save().pipe(Effect.either);
        if (saved._tag === "Left") {
          yield* restoreStoreToken(previousToken);
          return yield* Effect.fail(
            new SyncError({ message: `Gagal menyimpan token ke store: ${saved.left.message}` }),
          );
        }
        const secured = yield* vault.secureStoreFile().pipe(Effect.either);
        if (secured._tag === "Left") {
          yield* restoreStoreToken(previousToken);
          return yield* Effect.fail(vaultFailure(secured.left));
        }
      });
    }

    function applyConfigPatch(patch: SyncConfigPatch): Effect.Effect<SyncConfig, SyncError> {
      return configLock.withPermits(1)(
        Effect.gen(function* () {
          let snap = yield* reconcileVault();
          snapshot = snap;
          if (patch.baseUrl !== undefined) {
            const checked = validateBaseUrl(patch.baseUrl);
            if (!checked.ok) {
              return yield* Effect.fail(
                new SyncError({ message: checked.message, code: "bad_request" }),
              );
            }
          }
          const previousBaseUrl = yield* readBaseUrl();
          const previousStoreToken = yield* readStoreToken();
          let baseChanged = false;

          const rollbackBase = () =>
            baseChanged
              ? write(KEY_BASE_URL, previousBaseUrl).pipe(Effect.orElseSucceed(() => undefined))
              : Effect.void;

          if (patch.baseUrl !== undefined) {
            yield* write(KEY_BASE_URL, patch.baseUrl.trim());
            baseChanged = true;
          }

          const desiredFallback =
            patch.plaintextFallback === undefined
              ? snap.plaintextFallback
              : patch.plaintextFallback === true;

          if (patch.clearToken === true) {
            const cleared = yield* vault.clear().pipe(Effect.mapError(vaultFailure));
            const removed = yield* removeStoreToken();
            if (previousStoreToken !== null && !removed) {
              yield* rollbackBase();
              return yield* Effect.fail(
                new SyncError({
                  message:
                    "Token di memori dihapus, tetapi salinan lama di store.json gagal dihapus.",
                }),
              );
            }
            if (patch.plaintextFallback !== undefined) {
              yield* writeFallbackFlag(desiredFallback);
            }
            snap = {
              hasToken: false,
              tokenStorage: "none",
              keyringAvailable: cleared.keyringAvailable,
              migrationStatus: "none",
              plaintextFallback: desiredFallback,
              message: cleared.message,
            };
          } else if (patch.token !== undefined && patch.token.trim() !== "") {
            const token = patch.token.trim();
            if (snap.keyringAvailable) {
              const stored = yield* vault.store(token).pipe(Effect.either);
              if (stored._tag === "Left") {
                yield* rollbackBase();
                return yield* Effect.fail(vaultFailure(stored.left));
              }
              let removed = true;
              if (previousStoreToken !== null) removed = yield* removeStoreToken();
              if (patch.plaintextFallback !== undefined) {
                const flagged = yield* writeFallbackFlag(desiredFallback).pipe(Effect.either);
                if (flagged._tag === "Left") {
                  yield* rollbackBase();
                  return yield* Effect.fail(flagged.left);
                }
              }
              snap = {
                hasToken: true,
                tokenStorage: "os",
                keyringAvailable: true,
                migrationStatus: removed ? "ok" : "scrub-pending",
                plaintextFallback: desiredFallback,
                message: removed
                  ? null
                  : "Token sudah tersimpan aman, tetapi salinan lama di store.json belum dapat dihapus. Coba lagi.",
              };
            } else if (desiredFallback) {
              if (desiredFallback !== snap.plaintextFallback) {
                const flagged = yield* writeFallbackFlag(true).pipe(Effect.either);
                if (flagged._tag === "Left") {
                  yield* rollbackBase();
                  return yield* Effect.fail(flagged.left);
                }
              }
              const persisted = yield* persistPlaintextToken(token, previousStoreToken).pipe(
                Effect.either,
              );
              if (persisted._tag === "Left") {
                if (desiredFallback !== snap.plaintextFallback) {
                  yield* writeFallbackFlag(false).pipe(Effect.orElseSucceed(() => undefined));
                }
                yield* rollbackBase();
                return yield* Effect.fail(persisted.left);
              }
              const adopted = yield* vault.adopt(token, "plaintext-optin").pipe(Effect.either);
              if (adopted._tag === "Left") {
                yield* restoreStoreToken(previousStoreToken);
                yield* rollbackBase();
                return yield* Effect.fail(vaultFailure(adopted.left));
              }
              snap = {
                hasToken: true,
                tokenStorage: "plaintext-optin",
                keyringAvailable: false,
                migrationStatus: "ok",
                plaintextFallback: true,
                message:
                  "Penyimpanan aman sistem tidak tersedia. Token disimpan sebagai teks biasa di store.json karena opsi teks biasa diaktifkan.",
              };
            } else {
              if (previousStoreToken !== null) {
                const removed = yield* removeStoreToken();
                if (!removed) {
                  yield* rollbackBase();
                  return yield* Effect.fail(
                    new SyncError({
                      message:
                        "Token lama di store.json gagal dihapus; token tidak diubah. Coba lagi.",
                    }),
                  );
                }
              }
              const adopted = yield* vault.adopt(token, "memory").pipe(Effect.either);
              if (adopted._tag === "Left") {
                yield* rollbackBase();
                return yield* Effect.fail(vaultFailure(adopted.left));
              }
              if (patch.plaintextFallback !== undefined) {
                yield* writeFallbackFlag(false);
              }
              snap = {
                hasToken: true,
                tokenStorage: "memory",
                keyringAvailable: false,
                migrationStatus: "blocked",
                plaintextFallback: false,
                message:
                  "Penyimpanan aman sistem tidak tersedia. Token hanya berlaku sampai aplikasi ditutup dan tidak disimpan ke store.json.",
              };
            }
          } else if (
            patch.plaintextFallback !== undefined &&
            desiredFallback !== snap.plaintextFallback
          ) {
            if (desiredFallback) {
              const flagged = yield* writeFallbackFlag(true).pipe(Effect.either);
              if (flagged._tag === "Left") {
                yield* rollbackBase();
                return yield* Effect.fail(flagged.left);
              }
              snap = {
                ...snap,
                plaintextFallback: true,
                message:
                  snap.hasToken && snap.tokenStorage === "memory" && !snap.keyringAvailable
                    ? "Opsi teks biasa diaktifkan. Masukkan ulang token lalu Simpan untuk menyimpannya di store.json."
                    : snap.message,
              };
            } else {
              if (snap.keyringAvailable && previousStoreToken !== null && snap.tokenStorage !== "os") {
                const written = yield* vault.store(previousStoreToken).pipe(Effect.either);
                if (written._tag === "Right") {
                  const removed = yield* removeStoreToken();
                  if (!removed) {
                    yield* rollbackBase();
                    return yield* Effect.fail(
                      new SyncError({
                        message: "Salinan token di store.json gagal dihapus.",
                      }),
                    );
                  }
                  yield* writeFallbackFlag(false);
                  snap = {
                    ...snap,
                    hasToken: true,
                    tokenStorage: "os",
                    keyringAvailable: true,
                    migrationStatus: "ok",
                    plaintextFallback: false,
                    message: null,
                  };
                } else {
                  yield* rollbackBase();
                  return yield* Effect.fail(vaultFailure(written.left));
                }
              } else if (previousStoreToken !== null) {
                const removed = yield* removeStoreToken();
                if (!removed) {
                  yield* rollbackBase();
                  return yield* Effect.fail(
                    new SyncError({
                      message: "Salinan token di store.json gagal dihapus; opsi teks biasa belum dimatikan.",
                    }),
                  );
                }
                if (snap.tokenStorage !== "os") {
                  const adopted = yield* vault
                    .adopt(previousStoreToken, "memory")
                    .pipe(Effect.either);
                  if (adopted._tag === "Left") {
                    yield* rollbackBase();
                    return yield* Effect.fail(vaultFailure(adopted.left));
                  }
                }
                yield* writeFallbackFlag(false);
                snap = {
                  ...snap,
                  hasToken: snap.tokenStorage === "os" ? snap.hasToken : true,
                  tokenStorage: snap.tokenStorage === "os" ? "os" : "memory",
                  keyringAvailable: snap.tokenStorage === "os" ? snap.keyringAvailable : false,
                  migrationStatus: snap.tokenStorage === "os" ? snap.migrationStatus : "blocked",
                  plaintextFallback: false,
                  message:
                    snap.tokenStorage === "os"
                      ? snap.message
                      : "Opsi teks biasa dimatikan. Token tetap berlaku sampai aplikasi ditutup, tetapi tidak lagi disimpan di store.json.",
                };
              } else {
                yield* writeFallbackFlag(false);
                const nextStorage: TokenStorage =
                  snap.tokenStorage === "plaintext-optin"
                    ? snap.hasToken
                      ? "memory"
                      : "none"
                    : snap.tokenStorage;
                const memoryOnly =
                  snap.hasToken && snap.tokenStorage === "memory" && !snap.keyringAvailable;
                snap = {
                  ...snap,
                  tokenStorage: nextStorage,
                  plaintextFallback: false,
                  migrationStatus:
                    snap.tokenStorage === "plaintext-optin" ? "blocked" : snap.migrationStatus,
                  message:
                    snap.tokenStorage === "plaintext-optin" || memoryOnly
                      ? "Opsi teks biasa dimatikan. Token tetap berlaku sampai aplikasi ditutup, tetapi tidak lagi disimpan di store.json."
                      : snap.message,
                };
              }
            }
          }

          snapshot = snap;
          const live = yield* liveEnsure();
          if (live.enabled) {
            const ready = yield* liveRuntimeReady();
            if (ready) yield* connectLive(true);
          }
          return currentConfig(snap, yield* readBaseUrl());
        }),
      );
    }

    function setConfig(patch: SyncConfigPatch): Effect.Effect<SyncConfig, SyncError> {
      return Effect.gen(function* () {
        const kind: "connect" | "disconnect" | null =
          patch.clearToken === true
            ? "disconnect"
            : patch.baseUrl !== undefined ||
                (patch.token !== undefined && patch.token.trim() !== "")
              ? "connect"
              : null;
        if (kind === null) return yield* applyConfigPatch(patch);
        const attemptedBaseUrl =
          patch.baseUrl !== undefined && patch.baseUrl.trim() !== ""
            ? patch.baseUrl.trim()
            : yield* readBaseUrl().pipe(Effect.orElseSucceed(() => SYNC_CONFIG_DEFAULT.baseUrl));
        const outcome = yield* applyConfigPatch(patch).pipe(Effect.either);
        if (outcome._tag === "Left") {
          const error = outcome.left;
          if (kind === "connect") {
            yield* recordActivity({
              action: "sync.connect",
              entity: "sync",
              entityId: null,
              entityLabel: attemptedBaseUrl,
              outcome: "failed",
              detail: { baseUrl: attemptedBaseUrl, message: error.message },
            });
          } else {
            yield* recordActivity({
              action: "sync.disconnect",
              entity: "sync",
              entityId: null,
              entityLabel: attemptedBaseUrl,
              outcome: "failed",
              detail: {},
            });
          }
          return yield* Effect.fail(error);
        }
        const config = outcome.right;
        if (kind === "connect") {
          yield* recordActivity({
            action: "sync.connect",
            entity: "sync",
            entityId: null,
            entityLabel: config.baseUrl,
            detail: {
              baseUrl: config.baseUrl,
              ...(config.message === null ? {} : { message: config.message }),
            },
          });
        } else {
          yield* recordActivity({
            action: "sync.disconnect",
            entity: "sync",
            entityId: null,
            entityLabel: config.baseUrl,
            detail: {},
          });
        }
        return config;
      });
    }

    function migrateToken(): Effect.Effect<SyncConfig, SyncError> {
      return configLock.withPermits(1)(
        Effect.gen(function* () {
          const next = yield* reconcileVault();
          snapshot = next;
          const live = yield* liveEnsure();
          if (live.enabled && next.hasToken) {
            const ready = yield* liveRuntimeReady();
            if (ready) yield* connectLive(true);
          }
          return currentConfig(next, yield* readBaseUrl());
        }),
      );
    }

    /**
     * Validates a base URL and builds the endpoint target. Trailing slashes are
     * stripped here rather than trusted from the store: the Rust side appends
     * `/v2/...` to whatever it is given. A plain-`http` URL is refused unless it
     * names the local machine, because the token is a full read/write credential
     * and a token sent in the clear is a leaked token (§2.5).
     */
    function endpointOfBase(
      baseUrlInput: string,
      hasToken: boolean,
      tokenOverride?: string,
    ): Effect.Effect<Endpoint, SyncError> {
      return Effect.gen(function* () {
        const baseUrl = baseUrlInput.trim().replace(/\/+$/, "");
        if (baseUrl === "") {
          return yield* Effect.fail(
            new SyncError({
              message: "Alamat server belum diisi. Isi di Pengaturan → Sinkronisasi.",
              code: "bad_request",
            }),
          );
        }
        if (!hasToken) {
          return yield* Effect.fail(
            new SyncError({
              message: "Token sinkronisasi belum diisi. Isi di Pengaturan → Sinkronisasi.",
              code: "unauthorized",
              status: 401,
            }),
          );
        }
        const checked = validateBaseUrl(baseUrl);
        if (!checked.ok) {
          return yield* Effect.fail(
            new SyncError({ message: checked.message, code: "bad_request" }),
          );
        }
        const token =
          tokenOverride !== undefined && tokenOverride.trim() !== ""
            ? tokenOverride.trim()
            : undefined;
        return {
          baseUrl,
          deviceId: yield* deviceId(),
          ...(token === undefined ? {} : { token }),
        };
      });
    }

    function endpointOfConfig(): Effect.Effect<Endpoint, SyncError> {
      return Effect.gen(function* () {
        const config = yield* loadConfig();
        return yield* endpointOfBase(config.baseUrl, config.hasToken);
      });
    }

    /**
     * The Cek button's one question: does this server answer, and does this
     * token work against it? A typed token is a one-off override that is never
     * persisted; a blank field uses the token Rust already holds.
     */
    function checkHealth(input: SyncCheckInput): Effect.Effect<SyncHealth, SyncError> {
      return Effect.gen(function* () {
        const snap = yield* ensureSnapshot();
        const override = input.token?.trim() ?? "";
        const endpoint = yield* endpointOfBase(
          input.baseUrl,
          override !== "" || snap.hasToken,
          override !== "" ? override : undefined,
        );
        return yield* Effect.tryPromise({
          try: () => transport.health(endpoint),
          catch: toSyncError,
        });
      });
    }

    /**
     * `GET /v2/health` must report `protocol: 2` before a group route is called
     * (§2.8). Checked once per session: the server does not change protocol while
     * the app runs, and a request per cycle would be a request per cycle.
     *
     * A body that is not JSON is tolerated (a proxy or a minimal health endpoint);
     * a body that *does* carry `protocol` and names something other than 2 is a
     * refusal, because the base URL points at a server this client does not speak
     * to.
     */
    function ensureProtocol(endpoint: Endpoint): Effect.Effect<void, SyncError> {
      return Effect.gen(function* () {
        if (protocolChecked) return;
        const health = yield* Effect.tryPromise({
          try: () => transport.health(endpoint),
          catch: toSyncError,
        });
        let protocol: unknown;
        try {
          protocol = (JSON.parse(health.message) as { protocol?: unknown }).protocol;
        } catch {
          protocol = undefined;
          log.error(
            new Error(
              `sync: health check bukan JSON (protokol tidak terbaca): ${health.message.slice(0, 200)}`,
            ),
          );
        }
        if (typeof protocol === "number" && protocol !== 2) {
          return yield* Effect.fail(
            new SyncError({
              message: `Server ini memakai protokol ${protocol}, aplikasi membutuhkan protokol 2.`,
              code: "bad_request",
            }),
          );
        }
        protocolChecked = true;
      });
    }

    /** The statements, applied as one real transaction by `sync_merge` in Rust. */
    const mergeExecutor: MergeExecutor = (statements, what) =>
      statements.length === 0
        ? Effect.void
        : Effect.tryPromise({
            try: () => transport.merge(statements),
            catch: (error) =>
              new SyncError({
                message: `Sinkronisasi ${what} gagal disimpan: ${
                  error instanceof Error ? error.message : String(error)
                }`,
              }),
          }).pipe(Effect.asVoid);

    /**
     * The byte-channel claims a re-seed forgets, for the group that owns them.
     *
     * Both channels move files (the gallery's pictures and the combo covers), and a
     * re-seed re-claims both or neither: a device whose rows are being re-seeded has
     * no reason to still trust that the server holds its files (§8.7.1). The
     * re-claim is verified against the manifest, so a library the server never lost
     * costs one request and no bodies.
     */
    function forgetByteClaims(group: SyncGroup): Statement[] {
      if (group === "product") return [forgetUploadedBlobsStatement()];
      if (group === "combo") return [forgetUploadedComboCoversStatement()];
      return [];
    }

    /**
     * `Sinkronisasi Ulang`: every bookmark to zero and every row queued for push.
     *
     * This is the contract's seeding procedure (§13.4) and the recovery from a
     * refused bookmark (§9.8) in one shape: mark every row dirty, keep its content
     * and its clock, delete nothing. For a device whose rows predate v2 it is what
     * gives them a server-side counterpart.
     */
    function resetLocal(): Effect.Effect<void, SyncError> {
      return Effect.gen(function* () {
        const statements = SYNC_GROUPS.flatMap((group) => [
          ...markAllUnsyncedStatements(group),
          // The operator who presses Sinkronisasi Ulang is saying the server's copy
          // is not to be trusted, and that includes the objects behind the rows
          // (§8.7.1).
          ...forgetByteClaims(group),
          bookmarkStatement(group, 0),
        ]);
        // The same real transaction the merge uses: marking rows dirty and moving
        // the bookmark is one commit, not two.
        yield* mergeExecutor(statements, "reset");
        // The pre-table store keys must not resurrect a cursor the table just
        // reset; the table is authoritative from here on.
        for (const group of SYNC_GROUPS) {
          yield* store.remove(legacyBookmarkKey(group)).pipe(
            // A stale legacy key that survives a reset can resurrect an old
            // cursor the table just cleared, so the failure must be on record.
            Effect.tapErrorTag("StoreError", (error) =>
              Effect.sync(() =>
                log.error(`sync: gagal menghapus bookmark legacy ${group}: ${error.message}`),
              ),
            ),
            Effect.orElseSucceed(() => undefined),
          );
        }
        yield* store.remove(LEGACY_PARKED_KEY).pipe(
          Effect.tapErrorTag("StoreError", (error) =>
            Effect.sync(() =>
              log.error(`sync: gagal menghapus key uang tertahan legacy: ${error.message}`),
            ),
          ),
          Effect.orElseSucceed(() => undefined),
        );
        // `stocks` is a projection of the journal this reset is re-seeding, so it is
        // re-folded from it: Sinkronisasi Ulang is the operator's repair path, and a
        // catalogue whose cached costs came from somewhere else is exactly what they
        // are asking to be put right.
        const products = yield* db
          .selectMany<{ product_id: string }>(
            "SELECT DISTINCT product_id FROM product_events WHERE stock_id IS NOT NULL",
          )
          .pipe(
            // An empty list silently skips the stock re-fold — the repair path
            // this whole reset exists for — so the failure is recorded.
            Effect.tapErrorTag("DbError", (error) =>
              Effect.sync(() =>
                log.error(`sync: gagal membaca produk untuk re-fold stok: ${error.detail}`),
              ),
            ),
            Effect.orElseSucceed(() => []),
          );
        yield* mergeExecutor(
          yield* stockFoldStatements(
            db,
            products.map((row) => row.product_id),
          ),
          "product stocks",
        );
        yield* Effect.forEach(SYNC_GROUPS, (group) => refreshGroup(group), { discard: true });
        log.info(
          "sync: reset — every bookmark cleared, every synced row queued for push, file claims re-verified",
        );
      });
    }

    /**
     * The recovery for a bookmark the server will not serve (§9.8): `400` (the
     * bookmark is ahead of the server) and `410` (older than its retained
     * history) both mean "this device's mirror came from somewhere else".
     *
     * The re-seed keeps every row: the bookmark goes to `0` on a `400` and to the
     * server's `floor` on a `410` (never `0`, which is below the floor and would
     * loop), and every synced row is marked dirty. Nothing is deleted and no clock
     * is touched. The pull then re-uploads nothing it did not need to.
     */
    function reseed(group: SyncGroup, error: SyncError): Effect.Effect<void, SyncError> {
      return Effect.gen(function* () {
        const target = error.status === 410 ? Math.max(0, error.floor ?? 0) : 0;
        yield* mergeExecutor(
          [
            ...markAllUnsyncedStatements(group),
            // A server that refused the bookmark may have lost its object store
            // with the log, so this group's file claims go back on the queue (§8.7.1).
            ...forgetByteClaims(group),
            bookmarkStatement(group, target),
          ],
          `${group} re-seed`,
        );
        yield* refreshGroup(group);
        log.info(
          `sync: ${group} bookmark refused (${error.status ?? "?"}) — re-seeding from ${target}`,
        );
      });
    }

    function isRefusedBookmark(error: SyncError): boolean {
      return error.status === 400 || error.status === 410;
    }

    /** Parked money rows left after a cycle (§7.5) — a visible, retried state. */
    function pendingCount(group: SyncGroup): Effect.Effect<number> {
      return readParked(group).pipe(Effect.map((parked) => parked.length));
    }

    /**
     * Live rows hidden behind a soft-deleted parent (§6.6, §15.13).
     *
     * They are kept and still counted; this figure is how the screen can say so
     * instead of leaving them invisible.
     */
    function orphanCount(group: SyncGroup): Effect.Effect<number> {
      const query =
        group === "money"
          ? `SELECT COUNT(*) AS total FROM money m
             JOIN pockets p ON p.pocket_id = m.pocket_id
             WHERE m.money_deleted_at IS NULL AND p.pocket_deleted_at IS NOT NULL`
          : group === "product"
            ? `SELECT
                 (SELECT COUNT(*) FROM product_names c JOIN products p ON p.product_id = c.product_id
                   WHERE c.product_name_deleted_at IS NULL AND p.product_deleted_at IS NOT NULL)
               + (SELECT COUNT(*) FROM properties c JOIN products p ON p.product_id = c.product_id
                   WHERE c.property_deleted_at IS NULL AND p.product_deleted_at IS NOT NULL)
               + (SELECT COUNT(*) FROM listings c JOIN products p ON p.product_id = c.product_id
                   WHERE c.listing_deleted_at IS NULL AND p.product_deleted_at IS NOT NULL)
               + (SELECT COUNT(*) FROM images c JOIN products p ON p.product_id = c.product_id
                   WHERE c.image_deleted_at IS NULL AND p.product_deleted_at IS NOT NULL)
               -- A link is hidden by either end being deleted: the category is
               -- its other parent, and a live link under a dead one must not be
               -- drawn (and must not be lost either).
               + (SELECT COUNT(*) FROM product_category c
                   LEFT JOIN products p ON p.product_id = c.product_id
                   LEFT JOIN categories g ON g.category_id = c.category_id
                   WHERE c.product_category_deleted_at IS NULL
                     AND (p.product_deleted_at IS NOT NULL OR g.category_deleted_at IS NOT NULL)) AS total`
            : null;
      if (query === null) return Effect.succeed(0);
      return db.selectMany<{ total: number }>(query).pipe(
        Effect.map((rows) => rows[0]?.total ?? 0),
        Effect.tapErrorTag("DbError", (error) =>
          Effect.sync(() =>
            log.error(`sync: gagal menghitung baris yatim: ${error.detail}`),
          ),
        ),
        Effect.orElseSucceed(() => 0),
      );
    }

    /**
     * One group's cycle: pull until caught up, push what is owed, pull once more
     * (§9.2).
     *
     * One page = one request + one merge + one bookmark write, and the bookmark is
     * written **inside** that merge transaction (§9.4.1). A refused bookmark is
     * re-seeded once per group per run; a second refusal is a real failure and
     * stops the group instead of looping.
     *
     * ## The one bar
     *
     * The cycle's work is counted **before** it starts: this group's remaining log
     * (`meta.count`, asked for on the first page), the rows this device still owes,
     * and the image files each direction. `planCycle` turns those counts into the
     * three slices of one bar, so a run that is all push does not spend its first
     * 60% on a pull that had three changes in it. Within a slice the fraction is
     * measured — changes stored, rows acked, files landed — never guessed.
     *
     * ## The byte counters
     *
     * Under the bar, in both directions: bytes that actually crossed, and — while a
     * file pass is running — where that pass will end. The `bytes` are sums of real
     * lines and real files. A `total` exists only when it is *known* (the manifest
     * states every file's size before the pass starts); a row pass has no byte
     * total to offer, so it says so with `null` rather than projecting one from the
     * rows that happened to arrive. That projection rose as bigger rows turned up,
     * and being clamped upward it could never come back down — a denominator that
     * grew the longer the sync ran.
     */
    function groupCycle(
      group: SyncGroup,
      endpoint: Endpoint,
      untilSeq: number | null = null,
    ): Effect.Effect<GroupReport, SyncError> {
      return Effect.gen(function* () {
        let parked = yield* readParked(group);
        let pulled = 0;
        let noops = 0;
        let stale = 0;
        // Image bytes are their own channel (§8.7.1): no `seq`, no log entry, no
        // bookmark. Only the product group moves them, and both passes are bounded.
        let imagesUp = 0;
        let imagesAdopted = 0;
        let imagesDown = 0;
        // Two groups move bytes: the product gallery (`image` rows) and the combo
        // group's cover (`combos.combo_cover_name`). Both use the same
        // content-addressed channel; the row half is different, the byte half is
        // the same shape (see `blob.ts` / `combo-cover.ts`).
        const movesImages = group === "product";
        const movesCovers = group === "combo";
        const movesBytes = movesImages || movesCovers;
        /** The wire name of this group's aggregate entity, for the log (`record`). */
        const aggregateEntity =
          GROUPS[group].entities.find((entity) => entity.kind === "aggregate")?.entity ?? null;

        // The bookmark this run started from, and the first snapshot it saw.
        const startAt = yield* readBookmark(group);
        let target: number | null = null;

        // --- what this cycle owes, counted before the first request -----------
        //
        // The push backlog is a local count; the pull's size arrives with the first
        // page (`meta.count`), and the image work follows from it (one fetch pass
        // per page). Counted once: the plan is fixed for the whole cycle, and
        // `push` is handed the backlog so it does not scan every unsynced table a
        // second time.
        const pushRows = yield* countUnsynced(db, group);
        let plan: CyclePlan | null = null;
        /** Changes this cycle's pulls owe, once the server said (best estimate otherwise). */
        let pullChanges: number | null = null;

        // --- what has crossed so far ----------------------------------------
        let changesDone = 0;
        let pushedRows = 0;
        /**
         * True once a page came back with rows in it and not one of them was new.
         *
         * A re-seed pulls the whole log back over rows that are already here
         * (§9.8), and calling thirty such pages "Mengunduh" is a claim the run
         * cannot support. Naming it after the first page is evidence, not a guess:
         * the merge already knows it decided `noop` for every frame, which the
         * bookmark alone could never say. Sticky for the rest of the cycle — the
         * run is reconciling, whichever page proves it.
         */
        let matching = false;
        const moved = { rowsDown: 0, rowsUp: 0, imagesDown: 0, imagesUp: 0 };
        /**
         * The log entries this device's own push created in this cycle.
         *
         * Handed to the closing pull, which drops them on sight: they are this
         * device's rows coming straight back as `noop`s, and after a first upload
         * that is the whole catalogue — thirty-odd pages re-merged to change
         * nothing, with the bar already reading 100%.
         */
        const ownSeqs = new Set<number>();

        /** The group's byte counters, as the screen reads them (nothing owed right now). */
        const transfer = (sides?: { down?: TransferSide; up?: TransferSide }): GroupTransfer => ({
          down: sides?.down ?? side(moved.rowsDown + moved.imagesDown, 0),
          up: sides?.up ?? side(moved.rowsUp + moved.imagesUp, 0),
        });

        /** How far a stage is, as a 0…1 fraction of the units it was planned with. */
        const stageFraction = (stage: Stage, done: number): number => {
          if (plan === null) return 0;
          const units = plan.units[stage];
          if (units <= 0) return 1;
          return done / units;
        };

        /** Places this stage's own fraction on the cycle's single bar. */
        const staged = (stage: Stage, done: number): number =>
          plan === null ? 0 : place(plan.slices[stage], stageFraction(stage, done));

        const pullAll = (
          recover: boolean,
          stage: Stage,
          askCount: boolean,
          /** Entries this cycle's own push created — dropped, not merged (§9.2). */
          skip: ReadonlySet<number> | null = null,
          /** Hint target: keep pulling while the committed bookmark is below it. */
          targetSeq: number | null = null,
        ): Effect.Effect<void, SyncError> =>
          Effect.gen(function* () {
            const settling = stage === "settle";
            /**
             * Where this pull sits on the cycle's bar.
             *
             * The main pull counts what it has stored — changes plus image files
             * landed, against the units it was planned with. The closing pull has a
             * small fixed slice instead (`plan.units.settle`): it is one empty page
             * most of the time, and occasionally everything another till wrote in
             * the last minute, so a row count would swing its share mid-run. It
             * cannot measure itself, so the slice sits where it starts until the
             * last page lands — which is why the slice is a visible 1.5% instead of
             * rounding the bar up to 100% before this phase has begun.
             */
            const at = (imagesLanded: number, finished: boolean): number => {
              if (settling) {
                return place(plan?.slices.settle ?? { from: 0, to: 1 }, finished ? 1 : 0);
              }
              return staged(stage, changesDone * PLAN_UNITS.row + imagesLanded * PLAN_UNITS.image);
            };

            /**
             * Downloads the bytes this device is missing, `passes` at a time.
             *
             * A *pass* is bounded so a pull page never waits behind a thousand
             * photographs. The **sequence** is not: once the pages are done the drain
             * takes the whole budget, which is what makes one run leave a full copy
             * instead of twenty files per press.
             */
            const fetchBlobs = (passes?: number): Effect.Effect<void, SyncError> =>
              Effect.gen(function* () {
                // Bytes are cumulative across the call's passes, so the add-up
                // happens once it returns.
                let passBytes = 0;
                const onProgress = (tick: BlobTick): void => {
                  passBytes = tick.bytes;
                  // What is left of *this* pass, stated by the manifest before the
                  // first file moved. The only byte total in the whole cycle that
                  // is known rather than guessed.
                  const left =
                    tick.bytesTotal === null ? 0 : Math.max(0, tick.bytesTotal - tick.bytes);
                  publishGroup(group, {
                    phase: settling ? "settle" : "pull",
                    progress: at(imagesDown + tick.done, false),
                    message: `${movesCovers ? "Mengunduh sampul combo" : "Mengunduh gambar"} ${tick.done}/${tick.total}…`,
                    transfer: {
                      down: side(moved.rowsDown + moved.imagesDown + tick.bytes, left),
                      up: transfer().up,
                    },
                  });
                  pushLog([
                    {
                      kind: "image",
                      at: Date.now(),
                      group,
                      direction: "down",
                      name: tick.name,
                      done: tick.done,
                      total: tick.total,
                      outcome: tick.outcome,
                    },
                  ]);
                };
                const report = yield* movesImages
                  ? fetchImageBlobs({
                      db,
                      transport,
                      endpoint,
                      audit,
                      ...(passes === undefined ? {} : { maxPasses: passes }),
                      onProgress,
                    })
                  : fetchComboCoverBlobs({
                      db,
                      transport,
                      endpoint,
                      audit,
                      ...(passes === undefined ? {} : { maxPasses: passes }),
                      onProgress,
                    });
                moved.imagesDown += passBytes;
                imagesDown += report.fetched + report.adopted;
              });

            for (;;) {
              const after = yield* readBookmark(group);

              publishGroupNow(group, {
                phase: settling ? "settle" : "pull",
                message: settling
                  ? "Memeriksa perubahan lain…"
                  : matching
                    ? "Menyamakan data…"
                    : after === 0
                      ? "Mengunduh semua perubahan…"
                      : "Mengunduh perubahan…",
              });
              const outcome = yield* pullPageWithRetry({
                transport,
                endpoint,
                group,
                after,
                // Only the first request of a sequence asks: `count` costs the
                // server a scan of the whole remaining range, and a later page
                // already knows what was left.
                count: askCount,
                onProgress: () =>
                  // A page arrives whole, so there is nothing to report mid-request.
                  publishGroup(group, {
                    phase: settling ? "settle" : "pull",
                    message: settling
                      ? "Memeriksa perubahan lain…"
                      : matching
                        ? "Menyamakan data…"
                        : "Mengunduh perubahan…",
                  }),
              }).pipe(Effect.either);
              // Only the first request of this sequence asks for a count.
              askCount = false;

              if (outcome._tag === "Left") {
                if (!recover || !isRefusedBookmark(outcome.left)) {
                  return yield* Effect.fail(outcome.left);
                }
                yield* reseed(group, outcome.left);
                // The target of a re-seeded mirror is meaningless; the restart
                // sizes it again from the first page of the fresh pull.
                target = null;
                pullChanges = null;
                plan = null;
                return yield* pullAll(false, stage, true, skip, targetSeq);
              }

              const page = outcome.right;
              if (target === null && page.snapshot !== null && page.snapshot > startAt) {
                target = page.snapshot;
              }
              if (pullChanges === null) {
                // `meta.count` is this group's own backlog; without it (an older
                // server) the shared counter is the only denominator there is, so
                // the bar falls back to its old, coarser estimate.
                pullChanges = page.count ?? (target === null ? 0 : Math.max(0, target - startAt));
                // The byte channel's whole backlog: this run drains it, so the bar
                // is sized to the files that will cross, not to one pass of twenty.
                const images = movesImages
                  ? yield* countImageBlobs(db)
                  : movesCovers
                    ? yield* countComboCoverBlobs(db)
                    : { up: 0, down: 0 };
                plan = planCycle({ pullChanges, pushRows, images });
              }

              // §9.2: the closing pull hands back the entries this device's own push
              // created. They are `noop`s by construction — the row is already here,
              // with the seq the ack carried — so dropping them costs nothing and
              // saves re-merging (and re-folding stocks for) a whole catalogue. The
              // bookmark still advances past them: they were read, and skipping the
              // seq would make the next page the same page forever.
              const incoming = skip === null ? page.page : withoutSeqs(page.page, skip);
              const arrived =
                page.page.changes.length + page.page.aggregates.length + page.page.deletions.length;
              const frames =
                incoming.changes.length + incoming.aggregates.length + incoming.deletions.length;
              // A page that carried something and had all of it dropped revealed
              // nothing: no merge to write, no refresh to do, and nothing that could
              // have brought a picture this device is still missing.
              const echoPage = arrived > 0 && frames === 0;

              publishGroupNow(group, {
                phase: "merge",
                message: echoPage ? "Melewati data yang sudah ada…" : "Menyimpan hasil unduhan…",
              });
              // §3.3: `done.s`, never `meta.snapshot` — the page can stop early.
              // Never backwards: a page that reports a seq below the bookmark is
              // a broken server, and moving back would loop on the same page.
              const stored = Math.max(after, page.lastSeq);
              const merged = yield* mergePage(
                { db, execute: mergeExecutor, audit },
                group,
                incoming,
                parked,
                { bookmark: stored },
              );
              parked = merged.parked;
              if (!echoPage) yield* refreshGroup(group);
              // A record's tombstone voids journal rows, so the catalogue's cached
              // stock is stale even though this page carried no product row.
              if (!echoPage && merged.stockChanged && group !== "product") {
                yield* refreshGroup("product");
              }

              // The page's lines, written **after** its transaction committed: a
              // line may say "downloaded" only for data that is on disk, and a
              // page that failed to merge has nothing to announce. They describe
              // the incoming page minus the entries this device's own push
              // created — those were dropped above and never landed.
              //
              // A line is written from the **decision**, not from the frame (§9.8).
              // An identical row wrote nothing but a sync marker, and a `stale` row
              // was the local copy winning: printing both as "Mengunduh" is how a
              // re-seed came to look like a download of data the device already
              // had. So only the frames with something to say are named — the rows
              // this device took and the rows it kept — and the rest are counted in
              // the one summary line below.
              const now = Date.now();
              const lines: SyncLogEntry[] = [];
              /** The line one frame earned, or `null` when it has nothing to say. */
              const namedPull = (
                entity: string,
                row: PullChange["row"],
                seq: number,
              ): SyncLogEntry | null => {
                const decision = merged.decisions.get(seq);
                if (decision === "noop") return null;
                return {
                  kind: "pull",
                  at: now,
                  group,
                  entity,
                  label: labelOf(entity, row),
                  winner: decision === "stale" ? "local" : "server",
                };
              };
              for (const change of incoming.changes) {
                const line = namedPull(change.entity, change.row, change.seq);
                if (line !== null) lines.push(line);
              }
              for (const aggregate of incoming.aggregates) {
                if (aggregateEntity === null) continue;
                const line = namedPull(aggregateEntity, aggregate.row, aggregate.seq);
                if (line !== null) lines.push(line);
              }
              for (const deletion of incoming.deletions) {
                // No name: a `del` frame carries an id alone (§6).
                lines.push({ kind: "delete", at: now, group, entity: deletion.entity });
              }
              const { applied, noop, stale: lost, parked: stillParked } = merged.stats;
              // The page's rows are listed one by one above, so summarising them
              // again would be the same sentence twice. The line exists for what a
              // row cannot say: a lost row, a parked one, the rows this device
              // already had, and the page that came back carrying nothing but this
              // device's own entries (`Melewati 12 data yang sudah ada`).
              const skipped = echoPage ? arrived : 0;
              if (noop > 0 || lost > 0 || stillParked > 0 || skipped > 0) {
                lines.push({
                  kind: "merge",
                  at: now,
                  group,
                  applied,
                  noop: noop + skipped,
                  stale: lost,
                  parked: stillParked,
                });
              }
              pushLog(lines);

              noops += noop;
              changesDone += frames;
              moved.rowsDown += echoPage ? 0 : page.bytes;

              // §8.7.1 "bytes after the page": the page and its bookmark are
              // committed, so a picture that is still missing cannot hold either of
              // them back. One pass here; the rest of the backlog follows when the
              // pages are done (`fetchBlobs` below), so a run ends with every byte.
              if (movesBytes && !echoPage) yield* fetchBlobs(1);

              // The page proved whether this run is moving data or re-reading what
              // is already here; the message follows the evidence from the next
              // request on.
              if (applied === 0 && noop > 0) matching = true;
              pulled += frames;
              stale += merged.stats.stale;
              // Progress is published after the commit, so the bar only ever
              // reports data that is actually on disk.
              publishGroup(group, {
                phase: settling ? "settle" : "pull",
                progress: at(imagesDown, !page.more),
                message: settling
                  ? page.more
                    ? "Memeriksa perubahan lain…"
                    : "Pemeriksaan selesai"
                  : page.more
                    ? matching
                      ? "Menyamakan data…"
                      : "Mengunduh perubahan…"
                    : matching
                      ? "Data sudah sama"
                      : "Unduhan selesai",
                transfer: transfer(),
              });
              // A live hint carries the server's max applied seq for this group.
              // Keep pulling when the page ended below it (a commit raced the
              // hint or the server paged below the target); stop if a page made
              // no progress so a bad hint cannot loop forever.
              const reachedTarget =
                targetSeq === null || stored >= targetSeq || stored <= after;
              if (!page.more && reachedTarget) {
                // The pages are done; the rest of the pictures follow now. This is
                // the difference between "synced" and "downloaded the rows and
                // twenty photos".
                if (movesBytes) yield* fetchBlobs();
                return;
              }
            }
          });

        yield* pullAll(true, "pull", true, null, untilSeq);

        publishGroupNow(group, { phase: "push", message: "Mengunggah perubahan…" });
        const pushed = yield* push({
          db,
          transport,
          endpoint,
          group,
          execute: mergeExecutor,
          audit,
          // The same count the bar was planned with: counting again would scan
          // every unsynced table twice for a number already in hand.
          expected: pushRows,
          onProgress: (progress) => {
            pushedRows = progress.done;
            moved.rowsUp = progress.bytes;
            publishGroup(group, {
              phase: "push",
              progress: staged(
                "push",
                progress.done * PLAN_UNITS.row + imagesUp * PLAN_UNITS.image,
              ),
              message:
                progress.entity === null
                  ? "Mengunggah perubahan…"
                  : `Mengunggah ${progress.entity}…`,
              transfer: transfer(),
            });
          },
          // One line per acknowledged frame. The server answers each frame with
          // its own status, so this is the only place `stale` can be said per
          // row: a merge only knows how many rows it lost, not which.
          onFrames: (frames) => {
            const now = Date.now();
            pushLog(
              frames.map((frame) => ({
                kind: "push" as const,
                at: now,
                group,
                entity: frame.entity,
                label: frame.label,
                ack: frame.ack,
              })),
            );
          },
        });
        yield* refreshGroup(group);
        // A line the server refused is a row it does not have, so it is named here
        // rather than counted: the operator can only act on the server's sentence.
        // The row stays dirty, so the next run offers it again — this is not a lost
        // row, it is one nothing has been able to describe yet (§4.5).
        if (pushed.rejected.length > 0) {
          pushLog(
            pushed.rejected.map((rejection) => ({
              kind: "note" as const,
              at: Date.now(),
              group,
              text: `Server menolak ${rejection.entity}${rejection.label === null ? "" : ` ${rejection.label}`} — ${rejection.message}`,
              level: "error" as const,
            })),
          );
        }
        // The acked rows are the row half of the push; the entries it created are
        // the half the closing pull must not re-download.
        moved.rowsUp = pushed.bytes;
        pushedRows = pushed.pushed;
        for (const seq of pushed.written) ownSeqs.add(seq);

        // `stocks` is a projection of the journal, and a device folds it as it
        // writes its own events — but a journal that predates the projection (or
        // came from a schema migration) has never been folded, and its own rows no
        // longer come back through the closing pull to be folded there. So the fold
        // for what this push uploaded happens here, in its own transaction.
        if (movesImages && pushed.appliedJournal.length > 0) {
          yield* mergeExecutor(yield* stockFoldStatements(db, pushed.appliedJournal), "product");
          yield* refreshGroup(group);
        }

        // §8.7.1 "rows, then bytes": an upload carries the `version` the file was
        // produced for, and the server accepts bytes only for a row it already has.
        // Running after the push is what makes that true — and an upload for a
        // version the server answered `stale` never happens, because a stale row is
        // no longer the local clock.
        if (movesBytes) {
          let passBytes = 0;
          const onProgress = (tick: BlobTick): void => {
            passBytes = tick.bytes;
            // The files this pass is going to send, sized from disk before the
            // first one left — a real total, unlike a projection from average row
            // sizes.
            const left = tick.bytesTotal === null ? 0 : Math.max(0, tick.bytesTotal - tick.bytes);
            publishGroup(group, {
              phase: "push",
              progress: staged(
                "push",
                pushedRows * PLAN_UNITS.row + (imagesUp + tick.done) * PLAN_UNITS.image,
              ),
              message: `${movesCovers ? "Mengunggah sampul combo" : "Mengunggah gambar"} ${tick.done}/${tick.total}…`,
              transfer: {
                down: transfer().down,
                up: side(moved.rowsUp + moved.imagesUp + tick.bytes, left),
              },
            });
            pushLog([
              {
                kind: "image",
                at: Date.now(),
                group,
                direction: "up",
                name: tick.name,
                done: tick.done,
                total: tick.total,
                outcome: tick.outcome,
              },
            ]);
          };
          const uploads = yield* movesImages
            ? uploadImageBlobs({ db, transport, endpoint, onProgress })
            : uploadComboCoverBlobs({ db, transport, endpoint, onProgress });
          imagesUp += uploads.uploaded;
          imagesAdopted += uploads.adopted;
          moved.imagesUp += passBytes;
          // Files the server already held: nothing crossed the wire, and the screen
          // must not let that read as a run that re-uploaded the whole gallery.
          if (uploads.adopted > 0) {
            // They also count as resolved work for the bar. The plan was sized to the
            // whole backlog, and a run that adopts every file would otherwise stop
            // part-way along the push band and jump to 100% at the end.
            publishGroup(group, {
              phase: "push",
              progress: staged(
                "push",
                pushedRows * PLAN_UNITS.row +
                  (imagesUp + uploads.adopted) * PLAN_UNITS.image,
              ),
              message: "Mengunggah perubahan…",
              transfer: transfer(),
            });
            pushLog([
              {
                kind: "note",
                at: Date.now(),
                group,
                text: `${uploads.adopted} ${movesCovers ? "sampul combo" : "gambar"} sudah ada di server, tidak dikirim ulang`,
                level: "info",
              },
            ]);
          }
        }

        // §9.2 "pull → push → pull": the final pull picks up whatever another
        // till wrote while this one was pushing, and is usually one empty page.
        // The entries this device's own push created are dropped as they arrive
        // (`ownSeqs`) — they are this device's rows coming back, and re-merging
        // them is a page of `noop`s that costs a page's worth of waiting.
        const beforeSettle = pulled;
        yield* pullAll(false, "settle", false, ownSeqs, untilSeq);
        // The closing pull is usually one empty page, and saying so is the
        // difference between "it checked and there was nothing" and "it never
        // checked". A settle that did find something has its own lines above.
        if (pulled === beforeSettle) {
          pushLog([
            {
              kind: "note",
              at: Date.now(),
              group,
              text: "Tidak ada perubahan lain",
              level: "info",
            },
          ]);
        }

        // What the byte channel still owes, counted at the end of the cycle rather
        // than assumed: the drain stops early when a pass resolves nothing (a
        // tombstoned row, a file the server refuses), and a run that leaves
        // pictures behind must say so instead of calling itself finished.
        const imagesOwed = movesImages
          ? (yield* countImageBlobs(db)).up
          : movesCovers
            ? (yield* countComboCoverBlobs(db)).up
            : 0;
        if (imagesOwed > 0) {
          pushLog([
            {
              kind: "note",
              at: Date.now(),
              group,
              text: `${imagesOwed} ${movesCovers ? "sampul combo" : "gambar"} belum terkirim, dicoba lagi nanti`,
              level: "info",
            },
          ]);
        }

        return {
          bookmark: yield* readBookmark(group),
          pulled,
          noop: noops,
          pushed: pushed.pushed,
          // Anything the push could not send is part of this group's outcome, not
          // a footnote: the screen must not say "Selesai" over owed rows.
          remaining: pushed.remaining,
          // Rows the server refused outright: owed, and reported apart from
          // `remaining` so a run that could not describe a row says why.
          rejected: pushed.rejected.length,
          stale: stale + pushed.stale,
          pending: yield* pendingCount(group),
          orphans: yield* orphanCount(group),
          imagesUp,
          imagesAdopted,
          imagesDown,
          imagesOwed,
        };
      });
    }

    /**
     * The whole run: every group in order, one progress bar each.
     *
     * Every state published here carries this run's `startedAt`, so the status dot can
     * count elapsed time and a finished run still says when it began. The builder
     * is per-run on purpose: two runs must never blend their counters.
     *
     * A group's failure is its own, except `401`: an unauthorised device would
     * produce eight identical errors, so that one stops every group (§9.11).
     */
    function execute(
      mode: SyncMode,
      targets: ReadonlyMap<SyncGroup, number | null> | null = null,
      manual = false,
    ): Effect.Effect<SyncReport, SyncError> {
      const startedAt = Date.now();
      let pulled = 0;
      let pushed = 0;
      let rejected = 0;
      const state = (status: SyncStatus, fields: Partial<SyncState> = {}): SyncState => ({
        status,
        // A fresh counter pair per group per run: the byte totals are mutable state
        // with a lifetime, and a copy of `SYNC_IDLE`'s objects would be shared by
        // every run that ever started.
        groups: SYNC_IDLE.groups.map((entry) => ({ ...entry, transfer: idleTransfer() })),
        message: "",
        startedAt,
        finishedAt: null,
        // Empty on purpose at the start of a run: the log belongs to *this* run,
        // and the terminal publishes below carry the lines it has collected.
        logs: [],
        logsDropped: 0,
        report: null,
        error: null,
        ...fields,
      });

      return Effect.gen(function* () {
        // A run starts with an empty log, and a line still buffered from the
        // previous run must not land in it.
        pendingLogs = [];
        const endpoint = yield* endpointOfConfig();
        yield* ensureProtocol(endpoint);

        if (mode === "reset") {
          publishNow(state("preparing", { message: "Menyiapkan sinkronisasi ulang…" }));
          pushLog([
            {
              kind: "note",
              at: Date.now(),
              group: null,
              text: "Menghapus posisi sinkronisasi dan mengantrekan ulang semua data",
              level: "info",
            },
          ]);
          yield* resetLocal();
        }

        // A fresh run starts every bar at idle, so a previous run's "Selesai"
        // does not sit next to a group that is working again.
        publishNow(state("running", { message: "Menyinkronkan…" }));

        const reports = {} as Record<SyncGroup, GroupReport>;
        const failures: { group: SyncGroup; error: SyncError }[] = [];
        const plannedGroups =
          targets === null ? SYNC_GROUPS : SYNC_GROUPS.filter((group) => targets.has(group));

        for (const group of plannedGroups) {
          const outcome = yield* groupCycle(group, endpoint, targets?.get(group) ?? null).pipe(
            Effect.map((report) => ({ report, error: null as SyncError | null })),
            Effect.catchAll((error) =>
              Effect.succeed({ report: null, error: error as SyncError | null }),
            ),
          );

          if (outcome.error !== null) {
            const error = outcome.error;
            // The failure is a line in the log as well as the bar's caption: the
            // log is what an operator reads after the fact, and a group that
            // stopped says where.
            pushLog([{ kind: "note", at: Date.now(), group, text: error.message, level: "error" }]);
            publishGroupNow(group, {
              phase: "failed",
              message: error.message,
              error: error.message,
            });
            failures.push({ group, error });
            // `401` is the device, not the group: stop before the next group
            // produces the same error again.
            if (error.status === 401) break;
            continue;
          }

          const report = outcome.report;
          if (report === null) continue;
          reports[group] = report;
          pulled += report.pulled;
          pushed += report.pushed;
          rejected += report.rejected;
          // The one line a finished bar shows. Image counts only appear when the
          // product group actually moved bytes, so a money-only till is not told
          // about pictures it does not have.
          const parts = [`${downloadedOf(report)} diunduh`, `${report.pushed} diunggah`];
          // Rows that were already here are said apart: a re-seed crosses the whole
          // log back over data the device has, and calling that many rows
          // "downloaded" is the claim this report exists to avoid.
          if (report.noop > 0) parts.push(`${report.noop} sudah ada`);
          if (report.imagesUp > 0) parts.push(`${report.imagesUp} gambar diunggah`);
          if (report.imagesAdopted > 0)
            parts.push(`${report.imagesAdopted} gambar sudah ada di server`);
          if (report.imagesDown > 0) parts.push(`${report.imagesDown} gambar diunduh`);
          if (report.imagesOwed > 0) parts.push(`${report.imagesOwed} gambar belum terkirim`);
          // A group that still owes rows says so here. It is not an error — the
          // rows are on disk and the next run sends them — but a bar that claims
          // to be finished while a catalogue is half-uploaded is worse than a
          // slower run.
          if (report.remaining > 0) parts.push(`${report.remaining} belum terkirim`);
          if (report.rejected > 0) parts.push(`${report.rejected} ditolak server`);
          publishGroupNow(group, {
            phase: "done",
            progress: 1,
            message: `Selesai — ${parts.join(", ")}`,
            report,
          });
        }

        if (failures.length > 0) {
          const first = failures[0]!;
          const message =
            failures.length === 1
              ? first.error.message
              : `${first.error.message} (${failures.length} grup gagal)`;
          return yield* Effect.fail(new SyncError({ ...first.error, message }));
        }

        const complete = {} as Record<SyncGroup, GroupReport>;
        for (const group of SYNC_GROUPS) {
          const report = reports[group];
          if (report !== undefined) {
            complete[group] = report;
            continue;
          }
          // A full run must account for every group; a targeted live cycle only
          // visited the hinted groups, so the untouched ones carry a zero report.
          if (targets === null) {
            return yield* Effect.fail(
              new SyncError({ message: `Sinkronisasi grup ${group} tidak selesai` }),
            );
          }
          complete[group] = emptyGroupReport();
        }

        const totals = Object.values(complete).reduce(
          (sum, report) => ({
            pulled: sum.pulled + report.pulled,
            noop: sum.noop + report.noop,
            pushed: sum.pushed + report.pushed,
            stale: sum.stale + report.stale,
            rejected: sum.rejected + report.rejected,
            pending: sum.pending + report.pending,
            orphans: sum.orphans + report.orphans,
            remaining: sum.remaining + report.remaining,
            imagesOwed: sum.imagesOwed + report.imagesOwed,
          }),
          {
            pulled: 0,
            noop: 0,
            pushed: 0,
            stale: 0,
            rejected: 0,
            pending: 0,
            orphans: 0,
            remaining: 0,
            imagesOwed: 0,
          },
        );
        const report: SyncReport = { groups: complete, ...totals };
        // A run with rows still owed is not "selesai" in the one sense an operator
        // cares about; say it in the same sentence as the totals.
        const owedParts: string[] = [];
        if (totals.remaining > 0) owedParts.push(`${totals.remaining} baris belum terkirim`);
        if (totals.rejected > 0) owedParts.push(`${totals.rejected} ditolak server`);
        if (totals.imagesOwed > 0) owedParts.push(`${totals.imagesOwed} gambar belum terkirim`);
        const owed = owedParts.length > 0 ? ` — ${owedParts.join(", ")}` : "";
        publishNow(
          state("done", {
            groups: latest.groups,
            message: `Selesai — ${downloadedOf(totals)} diunduh, ${totals.pushed} diunggah${owed}`,
            // The lines this run wrote, carried over: `state` empties the log
            // because it also builds the run's *first* publish.
            logs: latest.logs,
            logsDropped: latest.logsDropped,
            report,
            finishedAt: Date.now(),
          }),
        );
        if (manual) {
          yield* recordActivity({
            action: "sync.run",
            entity: "sync",
            entityId: null,
            entityLabel: "Sinkronisasi",
            source: "ui",
            detail: {
              pulled: totals.pulled,
              pushed: totals.pushed,
              rejected: totals.rejected,
              durationMs: Date.now() - startedAt,
              source: "ui",
            },
          });
          if (mode === "reset") {
            yield* recordActivity({
              action: "sync.reset",
              entity: "sync",
              entityId: null,
              entityLabel: "Sinkronisasi ulang",
              source: "ui",
              detail: { groups: [...SYNC_GROUPS] },
            });
          }
        }
        return report;
      }).pipe(
        // The terminal states belong to the run, not to whoever is watching: a
        // background run's failure must be visible after the screen that started
        // it is long gone.
        Effect.catchAll((error) =>
          Effect.gen(function* () {
            publishNow(
              state("failed", {
                groups: latest.groups,
                message: error.message,
                error: error.message,
                logs: latest.logs,
                logsDropped: latest.logsDropped,
                finishedAt: Date.now(),
              }),
            );
            // The run is forked as a daemon, so this re-fail would otherwise
            // die unobserved — the app log is the only durable record of it.
            log.error(new Error(`sync: run gagal: ${error.message}`));
            if (manual) {
              yield* recordActivity({
                action: "sync.run",
                entity: "sync",
                entityId: null,
                entityLabel: "Sinkronisasi",
                outcome: "failed",
                source: "ui",
                detail: {
                  pulled,
                  pushed,
                  rejected,
                  durationMs: Date.now() - startedAt,
                  source: "ui",
                },
              });
              if (mode === "reset") {
                yield* recordActivity({
                  action: "sync.reset",
                  entity: "sync",
                  entityId: null,
                  entityLabel: "Sinkronisasi ulang",
                  outcome: "failed",
                  source: "ui",
                  detail: { groups: [...SYNC_GROUPS] },
                });
              }
            }
            return yield* Effect.fail(error);
          }),
        ),
        Effect.onInterrupt(() =>
          Effect.sync(() => {
            publishNow(
              state("cancelled", {
                groups: latest.groups,
                message: "Sinkronisasi dibatalkan",
                logs: latest.logs,
                logsDropped: latest.logsDropped,
                finishedAt: Date.now(),
              }),
            );
          }),
        ),
      );
    }

    /**
     * The loop, registering itself so `cancel` can interrupt it.
     *
     * A trigger that arrives while the loop is running asked for one more pass,
     * not for a second loop: queued targeted groups (or a queued full run) are
     * drained one pass at a time inside the same gate, so a burst of triggers
     * costs one extra cycle and a targeted/full run can never interleave (§9.11).
     */
    function loop(initial: QueuedRun): Effect.Effect<SyncReport, SyncError> {
      return Effect.withFiberRuntime((fiber) =>
        Effect.gen(function* () {
          yield* Ref.set(running, fiber);
          let ownsGate = true;
          return yield* Effect.gen(function* () {
            let current: QueuedRun | null = initial;
            let report: SyncReport | null = null;
            while (current !== null) {
              const request = current;
              report = yield* execute(
                request.mode,
                request.full ? null : request.targets,
                request.manual,
              );
              const next = yield* Ref.modify(gate, (state): readonly [QueuedRun | null, SyncGate] => {
                if (state.queued !== null) {
                  return [state.queued, { running: true, queued: null }];
                }
                return [null, { running: false, queued: null }];
              });
              // The gate is released atomically with observing no queued work;
              // a newer loop may own it now, so this loop must not clear it below.
              if (next === null) ownsGate = false;
              current = next;
            }
            return report!;
          }).pipe(
            Effect.ensuring(
              Effect.gen(function* () {
                yield* Ref.set(running, null);
                if (ownsGate) {
                  ownsGate = false;
                  yield* Ref.update(gate, (state) => ({ ...state, running: false, queued: null }));
                }
              }),
            ),
          );
        }),
      );
    }

    /**
     * Claims a queued request and starts its loop when nothing else owns the
     * gate and no scoped product sync is running.
     */
    function drainQueued(): Effect.Effect<void> {
      return Effect.gen(function* () {
        if (yield* Ref.get(scopedBusy)) return;
        const next = yield* Ref.modify(
          gate,
          (current): readonly [QueuedRun | null, SyncGate] => {
            if (current.running || current.queued === null) return [null, current];
            return [current.queued, { running: true, queued: null }];
          },
        );
        if (next === null) return;
        yield* loop(next).pipe(Effect.forkDaemon);
      });
    }

    /**
     * Starts the loop as a background task — the one door every trigger uses:
     * the button, live hints and the live local triggers all end up here, so
     * they share one gate and one queue (§9.11).
     */
    function startRequest(request: QueuedRun): Effect.Effect<SyncStart> {
      return Effect.gen(function* () {
        // A scoped product sync is foreground and briefly owns the database for
        // its product only. Queue live/manual requests instead of dropping them;
        // `syncProduct` drains this queue as soon as its scoped gate releases.
        if (yield* Ref.get(scopedBusy)) {
          yield* Ref.update(gate, (current) => ({
            ...current,
            queued: mergeQueued(current.queued, request),
          }));
          // If the scoped run released between the check and the enqueue, this
          // call owns the drain; otherwise `syncProduct`'s ensuring will do it.
          yield* drainQueued();
          return "already-running" as const;
        }

        // Atomic claim: two callers that both saw "not busy" must not both fork.
        type Claim =
          | { started: false }
          | { started: true; request: QueuedRun };
        const claimed = yield* Ref.modify(
          gate,
          (current): readonly [Claim, SyncGate] => {
            if (current.running) {
              return [
                { started: false },
                { running: true, queued: mergeQueued(current.queued, request) },
              ];
            }
            return [{ started: true, request }, { running: true, queued: null }];
          },
        );
        if (!claimed.started) return "already-running" as const;

        // A daemon, not a child of the caller: the run must outlive the fiber
        // that asked for it (a screen that unmounts, a dialog that closes).
        return yield* Effect.gen(function* () {
          yield* loop(claimed.request).pipe(Effect.forkDaemon);
          return "started" as const;
        }).pipe(
          // Between the claim and the fork there is no fiber to inherit the
          // release, so an interrupt here would leave the gate shut for the rest
          // of the session — every later `start` answering `already-running`.
          Effect.onInterrupt(() =>
            Ref.update(gate, (current) =>
              current.running ? { running: false, queued: null } : current,
            ),
          ),
        );
      });
    }

    /** Full run from the button or a live catch-up. */
    function startRun(mode: SyncMode, manual = false): Effect.Effect<SyncStart> {
      return startRequest(requestOf(mode, undefined, manual));
    }

    /** Targeted live cycle for one or more hinted/edited groups, in canonical order. */
    function startGroups(groups: ReadonlyMap<SyncGroup, number | null>): Effect.Effect<SyncStart> {
      if (groups.size === 0) return Effect.succeed("started" as const);
      return startRequest(requestOf("sync", groups));
    }

    // ------------------------------------------------------------------------
    // Live sync: opt-in WebSocket hints and live local triggers
    // ------------------------------------------------------------------------

    const liveRef = yield* SubscriptionRef.make<LiveState>(LIVE_IDLE);
    let liveLoaded = false;
    let activeLiveKey: string | null = null;
    const liveArmed = yield* Ref.make(false);
    /** Pending hint targets, coalesced until `LIVE_HINT_DEBOUNCE_MS`; resync clears. */
    const pendingHints = yield* Ref.make<Map<SyncGroup, number | null>>(new Map());

    function liveEnsure(): Effect.Effect<LiveState> {
      return Effect.gen(function* () {
        if (!liveLoaded) {
          const stored = yield* read<unknown>(LIVE_KEY, null);
          const next: LiveState = { ...LIVE_IDLE, enabled: normalizeLive(stored).enabled };
          liveLoaded = true;
          yield* SubscriptionRef.set(liveRef, next);
        }
        return yield* SubscriptionRef.get(liveRef);
      });
    }

    function updateLive(patch: Partial<LiveState>): Effect.Effect<void> {
      return SubscriptionRef.update(liveRef, (current) => ({ ...current, ...patch }));
    }

    /** True only while the live setting is on AND its socket is actually connected. */
    function isLiveFast(): Effect.Effect<boolean> {
      return SubscriptionRef.get(liveRef).pipe(
        Effect.map((live) => live.enabled && live.connection === "connected"),
      );
    }

    function disconnectLive(): Effect.Effect<void> {
      return Effect.gen(function* () {
        activeLiveKey = null;
        yield* Effect.tryPromise({
          try: () => liveTransport.stop(),
          catch: (cause) => new Error(cause instanceof Error ? cause.message : String(cause)),
        }).pipe(
          Effect.tapError((error) =>
            Effect.sync(() => log.error(new Error(`sync live: gagal menghentikan koneksi: ${error.message}`))),
          ),
          Effect.orElseSucceed(() => undefined),
        );
        yield* updateLive({ connection: "off", retryInMs: null, message: null });
      });
    }

    function connectLive(force: boolean): Effect.Effect<void> {
      return Effect.gen(function* () {
        const live = yield* liveEnsure();
        const stopIfRunning = Effect.gen(function* () {
          if (activeLiveKey !== null) yield* disconnectLive();
          else yield* updateLive({ connection: "off", retryInMs: null, message: null });
        });
        if (!live.enabled) {
          yield* stopIfRunning;
          return;
        }
        const configOutcome = yield* loadConfig().pipe(Effect.either);
        if (configOutcome._tag === "Left") {
          yield* stopIfRunning;
          const message = configOutcome.left.message;
          log.error(new Error(`sync live: gagal membaca konfigurasi: ${message}`));
          yield* updateLive({ connection: "unsupported", retryInMs: null, message });
          return;
        }
        const config = configOutcome.right;
        const baseUrl = config.baseUrl.trim();
        if (baseUrl === "" || !config.hasToken) {
          yield* stopIfRunning;
          return;
        }
        const outcome = yield* endpointOfBase(config.baseUrl, config.hasToken).pipe(Effect.either);
        if (outcome._tag === "Left") {
          yield* stopIfRunning;
          const message = outcome.left.message;
          log.error(new Error(`sync live: konfigurasi tidak valid: ${message}`));
          yield* updateLive({ connection: "unsupported", retryInMs: null, message });
          return;
        }
        const endpoint = outcome.right;
        const key = endpoint.baseUrl;
        const current = yield* SubscriptionRef.get(liveRef);
        if (!force && key === activeLiveKey && current.connection !== "off") return;
        activeLiveKey = key;
        yield* updateLive({ connection: "connecting", retryInMs: null, message: null });
        const started = yield* Effect.tryPromise({
          try: () => liveTransport.start(endpoint),
          catch: (cause) => new Error(cause instanceof Error ? cause.message : String(cause)),
        }).pipe(Effect.either);
        if (started._tag === "Left") {
          activeLiveKey = null;
          const message = started.left.message;
          log.error(new Error(`sync live: gagal memulai koneksi: ${message}`));
          yield* updateLive({ connection: "unsupported", retryInMs: null, message });
        }
      });
    }

    function listenLiveStates(): Effect.Effect<void> {
      return Effect.gen(function* () {
        let connected = false;
        yield* Stream.runForEach(liveTransport.states, (event) =>
          Effect.gen(function* () {
            const current = yield* liveEnsure();
            if (!current.enabled && event.state !== "stopped") {
              connected = false;
              return;
            }
            const connection: LiveStatus = event.state === "stopped" ? "off" : event.state;
            yield* updateLive({
              connection,
              retryInMs: event.retryInMs ?? null,
              message: event.message ?? null,
            });
            const nowConnected = connection === "connected";
            if (nowConnected && !connected) {
              connected = true;
              // No replay buffer: every connect/reconnect pulls all groups once
              // from their committed bookmarks to close whatever gap there was.
              yield* startRun("sync");
            } else if (!nowConnected) {
              connected = false;
            }
          }),
        );
      });
    }

    function listenLiveHints(): Effect.Effect<void> {
      return Stream.runForEach(
        liveTransport.hints.pipe(
          // A hint only means something while the socket is actually up. Replays
          // or late frames after a drop are ignored; reconnect catch-up covers.
          Stream.filterEffect(() => isLiveFast()),
          Stream.tap((hint) =>
            Effect.gen(function* () {
              const group = hint.group;
              if (!isSyncGroup(group)) return;
              const seq =
                typeof hint.seq === "number" && Number.isFinite(hint.seq) ? hint.seq : null;
              yield* Ref.update(pendingHints, (current) => {
                const next = new Map(current);
                next.set(group, maxSeq(current.get(group) ?? null, seq));
                return next;
              });
            }),
          ),
          Stream.debounce(LIVE_HINT_DEBOUNCE_MS),
          Stream.mapEffect(() =>
            Ref.modify(
              pendingHints,
              (current): readonly [Map<SyncGroup, number | null>, Map<SyncGroup, number | null>] => [
                current,
                new Map(),
              ],
            ),
          ),
        ),
        (targets) =>
          Effect.gen(function* () {
            if (targets.size === 0) return;
            if (!(yield* isLiveFast())) return;
            yield* startGroups(targets);
          }),
      );
    }

    /**
     * Server `resync` (in-process admin data wipe): supersede any pending
     * targeted hints and run one full all-group catch-up from local bookmarks.
     * Never advance a bookmark from the frame; pulls will re-seed a reset server.
     */
    function listenLiveResyncs(): Effect.Effect<void> {
      return Stream.runForEach(liveTransport.resyncs, (event) =>
        Effect.gen(function* () {
          if (!(yield* isLiveFast())) return;
          log.info(`sync live: resync diminta server (${event.reason ?? "unknown"})`);
          yield* Ref.set(pendingHints, new Map());
          yield* startRun("sync");
        }),
      );
    }

    /**
     * Local edits while live is connected: debounce a burst, collect every
     * touched group, then run targeted cycles for them only. When live is not
     * connected, edits wait for a manual sync or reconnect catch-up. A socket
     * drop during the short debounce also drops only this wakeup: the row is
     * already dirty in SQLite and reconnect catch-up or a manual sync sends it
     * (there is deliberately no automatic offline fallback).
     */
    function listenLiveTriggers(): Effect.Effect<void> {
      return Effect.gen(function* () {
        const pending = yield* Ref.make<Set<SyncGroup>>(new Set());
        yield* Stream.runForEach(
          trigger.changes.pipe(
            Stream.filterEffect(() => isLiveFast()),
            Stream.tap((group) =>
              Ref.update(pending, (current) => {
                const next = new Set(current);
                next.add(group);
                return next;
              }),
            ),
            Stream.debounce(LIVE_DEBOUNCE_MS),
            Stream.mapEffect(() =>
              Ref.modify(pending, (current): readonly [SyncGroup[], Set<SyncGroup>] => [
                [...current],
                new Set(),
              ]),
            ),
          ),
          (groups) =>
            Effect.gen(function* () {
              if (groups.length === 0) return;
              if (!(yield* isLiveFast())) return;
              const targets = new Map<SyncGroup, number | null>();
              for (const group of groups) targets.set(group, null);
              yield* startGroups(targets);
            }),
        );
      });
    }

    function liveRuntimeReady(): Effect.Effect<boolean> {
      return Effect.gen(function* () {
        const first = yield* Ref.modify(liveArmed, (value): readonly [boolean, boolean] =>
          value ? [false, value] : [true, true],
        );
        if (!first) return true;
        yield* liveEnsure();
        const attached = yield* liveTransport.listen().pipe(Effect.either);
        if (attached._tag === "Left") {
          yield* Ref.set(liveArmed, false);
          const message = attached.left.message;
          log.error(new Error(`sync live: ${message}`));
          yield* updateLive({ connection: "unsupported", retryInMs: null, message });
          return false;
        }
        yield* listenLiveStates().pipe(
          Effect.tapErrorCause((cause) =>
            Effect.sync(() => log.error(new Error(`sync live: listener state mati: ${String(cause)}`))),
          ),
          Effect.forkDaemon,
          Effect.asVoid,
        );
        yield* listenLiveHints().pipe(
          Effect.tapErrorCause((cause) =>
            Effect.sync(() => log.error(new Error(`sync live: listener hint mati: ${String(cause)}`))),
          ),
          Effect.forkDaemon,
          Effect.asVoid,
        );
        yield* listenLiveResyncs().pipe(
          Effect.tapErrorCause((cause) =>
            Effect.sync(() => log.error(new Error(`sync live: listener resync mati: ${String(cause)}`))),
          ),
          Effect.forkDaemon,
          Effect.asVoid,
        );
        yield* listenLiveTriggers().pipe(
          Effect.tapErrorCause((cause) =>
            Effect.sync(() =>
              log.error(new Error(`sync live: listener local mati: ${String(cause)}`)),
            ),
          ),
          Effect.forkDaemon,
          Effect.asVoid,
        );
        return true;
      });
    }

    return {
      config: {
        get: () => getConfig(),
        set: (patch) => setConfig(patch),
        migrate: () => migrateToken(),
        // The same mint-and-persist the sync itself uses: one definition, so the
        // id on screen is the id that reaches the server's log.
        deviceId: () => deviceId(),
      },
      check: (input) => configLock.withPermits(1)(checkHealth(input)),
      cursor: (group: SyncGroup = "money") => readBookmark(group),
      run: (mode) => loop(requestOf(mode, undefined, true)),
      start: (mode) => startRun(mode, true),
      notify: (groups) =>
        Effect.forEach(
          new Set(groups),
          (group) => trigger.publish(group),
          { discard: true },
        ),
      /**
       * Live sync: the stored connection policy and its state stream.
       */
      live: {
        get: () => liveEnsure(),
        changes: Stream.unwrap(liveEnsure().pipe(Effect.as(liveRef.changes))),
        set: (patch) =>
          Effect.gen(function* () {
            const before = yield* liveEnsure();
            const enabled = patch.enabled === undefined ? before.enabled : patch.enabled === true;
            // Persist first: a refused write must return an error with the old
            // effective state still in place (and no reconnect/stop side effect).
            yield* write(LIVE_KEY, { enabled });
            yield* updateLive(
              enabled
                ? { enabled }
                : { enabled, connection: "off", retryInMs: null, message: null },
            );
            const ready = yield* liveRuntimeReady();
            if (ready) {
              if (enabled) yield* connectLive(true);
              else yield* disconnectLive();
            }
            return yield* SubscriptionRef.get(liveRef);
          }),
        arm: () =>
          Effect.gen(function* () {
            yield* liveEnsure();
            const ready = yield* liveRuntimeReady();
            if (ready) yield* connectLive(false);
          }),
      },
      syncProduct: (productId) =>
        Effect.gen(function* () {
          const id = productId.trim();
          if (id === "") {
            return yield* Effect.fail(
              new SyncError({
                message: "Produk tidak dikenal untuk sinkronisasi",
                code: "bad_request",
              }),
            );
          }

          // Claim the scoped gate atomically; two clicks must not run two pushes
          // over the same rows. The full-run gate is checked after, and the
          // `ensuring` releases this one on that failure too.
          const free = yield* Ref.modify(scopedBusy, (current): readonly [boolean, boolean] =>
            current ? [false, current] : [true, true],
          );
          if (!free) {
            return yield* Effect.fail(
              new SyncError({
                message: "Sinkronisasi produk lain sedang berjalan",
                code: "busy",
              }),
            );
          }

          return yield* Effect.gen(function* () {
            const fullRunning = yield* isBusy;
            if (fullRunning) {
              return yield* Effect.fail(
                new SyncError({
                  message: "Sinkronisasi lain sedang berjalan. Coba lagi setelah selesai.",
                  code: "busy",
                }),
              );
            }

            const endpoint = yield* endpointOfConfig();
            yield* ensureProtocol(endpoint);

            return yield* syncOneProduct({
              db,
              transport,
              endpoint,
              productId: id,
              execute: mergeExecutor,
              audit,
              refresh: () => refreshGroup("product"),
            });
          }).pipe(
            Effect.ensuring(
              Effect.gen(function* () {
                yield* Ref.set(scopedBusy, false);
                yield* drainQueued();
              }),
            ),
          );
        }),
      cancel: () =>
        Effect.gen(function* () {
          const current = yield* Ref.get(running);
          if (current === null) return;
          // Said before the interrupt: delivery happens at the loop's next async
          // boundary, so an in-flight request or merge settles first.
          publishNow({
            ...latest,
            status: "cancelling",
            message: "Membatalkan…",
            finishedAt: null,
          });
          yield* Fiber.interrupt(current);
        }),
      // A `SubscriptionRef.changes` stream already replays the current value, so
      // a dot or panel that mounts in the middle of a run paints immediately.
      state: stateRef.changes,
    };
  }),
);
