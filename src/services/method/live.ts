import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import {
  MethodError,
  MethodService,
  type Method,
  type MethodCatalog,
  type MethodDefaults,
  type MethodInput,
} from ".";
import {
  DEFAULTABLE_KINDS,
  METHOD_NAMES,
  type DefaultableKind,
  type MethodKind,
} from "~/lib/constants";
import { log } from "~/lib/log";
import { ActivityService, type ActivityInput } from "../activity";
import { diffFields } from "../activity/diff";
import { DatabaseService } from "../db";
import { StoreService } from "../store";
import { generateId } from "~/lib/random";
import { captureSyncTrigger } from "../sync/trigger";

type MethodRow = {
  method_id: string;
  method_internal_name: string | null;
  method_public_name: string | null;
  method_kind: MethodKind;
  method_deleted_at: number | null;
};

// The catalog is a handful of rows. There is no `method_ordering` column, so
// SQLite's NULLS-first ordering puts each kind's base method (internal name IS
// NULL) ahead of its named variants.
const SELECT_METHODS = `
  SELECT method_id, method_internal_name, method_public_name, method_kind, method_deleted_at
  FROM methods
  WHERE method_deleted_at IS NULL
  ORDER BY method_kind, method_internal_name`;

// The defaults live in store.json rather than the table, one key per kind. It is
// a preference about how the POS pays, not a property of the method.
const DEFAULT_KEY = (kind: DefaultableKind) => `default-${kind}`;

function rowToMethod(row: MethodRow): Method {
  return {
    id: row.method_id,
    internalName: row.method_internal_name,
    publicName: row.method_public_name,
    kind: row.method_kind,
    deletedAt: row.method_deleted_at,
  };
}

export const MethodLive = Layer.effect(
  MethodService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;
    const notify = yield* captureSyncTrigger();
    const store = yield* StoreService;

    // One ref holds both slices: the catalog lives in SQLite and the defaults in
    // store.json, and the page has to render them together.
    const ref = yield* SubscriptionRef.make<MethodCatalog>({ methods: [], defaults: {} });
    let loaded = false;

    function toMethodError(error: { message: string }): MethodError {
      return new MethodError({ message: error.message });
    }

    function loadMethods(): Effect.Effect<Method[], MethodError> {
      return db.selectMany<MethodRow>(SELECT_METHODS).pipe(
        Effect.mapError(toMethodError),
        Effect.map((rows) => rows.map(rowToMethod)),
      );
    }

    function loadDefaults(): Effect.Effect<MethodDefaults, MethodError> {
      return Effect.gen(function* () {
        const entries = yield* Effect.forEach(
          DEFAULTABLE_KINDS,
          (kind) =>
            store.get<unknown>(DEFAULT_KEY(kind)).pipe(
              // An unset default and one that was just cleared are the same thing.
              Effect.catchTag("NotFound", () => Effect.succeed(null)),
              Effect.mapError(toMethodError),
              Effect.map((id) => [kind, id] as const),
            ),
          { concurrency: "unbounded" },
        );
        const defaults: MethodDefaults = {};
        for (const [kind, id] of entries) {
          if (typeof id === "string" && id !== "") defaults[kind] = id;
        }
        return defaults;
      });
    }

    function load(): Effect.Effect<MethodCatalog, MethodError> {
      return Effect.all([loadMethods(), loadDefaults()], { concurrency: "unbounded" }).pipe(
        Effect.map(([methods, defaults]) => ({ methods, defaults })),
      );
    }

    function hydrate(): Effect.Effect<void, MethodError> {
      return Effect.gen(function* () {
        const catalog = yield* load();
        yield* SubscriptionRef.set(ref, catalog);
        loaded = true;
      });
    }

    /**
     * Re-reads only the `methods` slice. The defaults live in store.json and are
     * only written by `set.default`, which patches the ref itself — so a rename
     * or a delete has no reason to re-read every default key.
     */
    function refreshMethods(): Effect.Effect<void, MethodError> {
      return Effect.gen(function* () {
        const methods = yield* loadMethods();
        yield* SubscriptionRef.update(ref, (catalog) => ({ ...catalog, methods }));
      });
    }

    function ensureLoaded(): Effect.Effect<void, MethodError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    function readMethod(
      id: string,
    ): Effect.Effect<
      { internalName: string | null; publicName: string | null; kind: MethodKind } | null,
      MethodError
    > {
      return db
        .selectMany<{
          method_internal_name: string | null;
          method_public_name: string | null;
          method_kind: MethodKind;
        }>(
          "SELECT method_internal_name, method_public_name, method_kind FROM methods WHERE method_id = $1 AND method_deleted_at IS NULL",
          [id],
        )
        .pipe(
          Effect.mapError(toMethodError),
          Effect.map((rows) => {
            const row = rows[0];
            return row === undefined
              ? null
              : {
                  internalName: row.method_internal_name,
                  publicName: row.method_public_name,
                  kind: row.method_kind,
                };
          }),
        );
    }

    function commit(
      statements: { sql: string; bindings: (string | number | null)[] }[],
      event: ActivityInput,
    ) {
      // The one place a local method write passes — see `notifySync` in
      // `../sync/trigger` for why the announcement lives here.
      return activity
        .tx(statements, event)
        .pipe(Effect.mapError(toMethodError), Effect.zipRight(notify("method")));
    }

    const snapshots = Stream.unwrap(ensureLoaded().pipe(Effect.as(ref.changes)));

    return {
      get: {
        all: () => ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(ref)), Effect.map(all)),
        catalog: () => ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(ref))),
        // Both views come off the one ref, so `changes` re-emits when only the
        // defaults moved; the method array keeps its identity, so readers that
        // only care about the catalog see the same list.
        changes: snapshots.pipe(Stream.map(all)),
        catalogChanges: snapshots,
      },
      add(input: MethodInput) {
        return Effect.gen(function* () {
          const id = generateId();
          const now = Date.now();
          yield* commit(
            [
              {
                sql: `INSERT INTO methods (
                  method_id, method_internal_name, method_public_name, method_kind,
                  method_deleted_at, method_updated_at, method_sync_at
                ) VALUES ($1, $2, $3, $4, NULL, $5, NULL)`,
                bindings: [id, input.internalName, input.publicName, input.kind, now],
              },
            ],
            {
              action: "method.create",
              entity: "method",
              entityId: id,
              entityLabel: input.internalName,
              detail: {
                internalName: input.internalName,
                publicName: input.publicName,
                kind: input.kind,
              },
            },
          );
          yield* refreshMethods();
          return id;
        });
      },
      set: {
        names(id, internalName, publicName) {
          return Effect.gen(function* () {
            const before = yield* readMethod(id);
            if (before === null) return;
            if (before.internalName === internalName && before.publicName === publicName) return;
            const now = Date.now();
            yield* commit(
              [
                {
                  sql: `UPDATE methods SET
                    method_internal_name = $1, method_public_name = $2,
                    method_updated_at = max($3, method_updated_at + 1), method_sync_at = NULL
                  WHERE method_id = $4`,
                  bindings: [internalName, publicName, now, id],
                },
              ],
              {
                action: "method.update",
                entity: "method",
                entityId: id,
                entityLabel: internalName,
                detail: {
                  changes: diffFields(
                    {
                      internalName: before.internalName,
                      publicName: before.publicName,
                    },
                    { internalName, publicName },
                    ["internalName", "publicName"],
                  ),
                },
              },
            );
            yield* refreshMethods();
          });
        },
        default(kind, id) {
          return Effect.gen(function* () {
            const catalog = yield* SubscriptionRef.get(ref);
            const previousId = catalog.defaults[kind] ?? null;
            if (previousId === id) return;
            const labelOf = (methodId: string | null) => {
              if (methodId === null) return null;
              const method = catalog.methods.find((entry) => entry.id === methodId);
              if (method === undefined) return null;
              return method.internalName ?? METHOD_NAMES[method.kind];
            };
            const from = labelOf(previousId);
            const to = labelOf(id);
            yield* (
              id === null ? store.remove(DEFAULT_KEY(kind)) : store.set(DEFAULT_KEY(kind), id)
            ).pipe(Effect.mapError(toMethodError));
            yield* SubscriptionRef.update(ref, (catalog) => {
              const defaults = { ...catalog.defaults };
              if (id === null) delete defaults[kind];
              else defaults[kind] = id;
              return { ...catalog, defaults };
            });
            // The default lives in store.json, not SQL; the write above already
            // happened, so the event is best-effort and never fails the save.
            yield* activity
              .record({
                action: "method.default_update",
                entity: "method",
                entityId: id,
                entityLabel: to ?? METHOD_NAMES[kind],
                detail: { kind, from, to },
              })
              .pipe(
                Effect.catchAll((error) =>
                  Effect.sync(() =>
                    log.error(`method: gagal mencatat perubahan default: ${error.message}`),
                  ),
                ),
              );
          });
        },
      },
      delete: {
        byId(id) {
          return Effect.gen(function* () {
            const before = yield* readMethod(id);
            if (before === null) return;
            const now = Date.now();
            // Soft delete: `record_methods` has a foreign key onto this row.
            yield* commit(
              [
                {
                  sql: `UPDATE methods SET
                    method_deleted_at = max($1, method_updated_at + 1),
                    method_updated_at = max($1, method_updated_at + 1), method_sync_at = NULL
                  WHERE method_id = $2`,
                  bindings: [now, id],
                },
              ],
              {
                action: "method.delete",
                entity: "method",
                entityId: id,
                entityLabel: before.internalName ?? before.kind,
                detail: {
                  internalName: before.internalName,
                  publicName: before.publicName,
                  kind: before.kind,
                },
              },
            );
            yield* refreshMethods();
          });
        },
      },
      refresh: () => hydrate(),
    };
  }),
);

function all(catalog: MethodCatalog): Method[] {
  return catalog.methods;
}
