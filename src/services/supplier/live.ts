import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { SupplierError, SupplierService, type Supplier, type SupplierInput } from ".";
import { ActivityService, type ActivityInput } from "../activity";
import { diffFields, hasChanges } from "../activity/diff";
import { type Binding, type DbError, DatabaseService } from "../db";
import { generateId } from "~/lib/random";
import { captureSyncTrigger } from "../sync/trigger";

type SupplierRow = {
  supplier_id: string;
  supplier_name: string;
  supplier_note: string;
  supplier_updated_at: number;
  supplier_sync_at: number | null;
};

// Internal state keeps sync bookkeeping even though the public contract only
// exposes `Supplier`.
type SupplierState = Supplier & { updatedAt: number; syncAt: number | null };

function rowToSupplierState(row: SupplierRow): SupplierState {
  return {
    id: row.supplier_id,
    name: row.supplier_name,
    note: row.supplier_note,
    updatedAt: row.supplier_updated_at,
    syncAt: row.supplier_sync_at,
  };
}

function toSupplier({ id, name, note }: SupplierState): Supplier {
  return { id, name, note };
}

function sortByName(suppliers: readonly SupplierState[]): SupplierState[] {
  return [...suppliers].sort((a, b) => a.name.localeCompare(b.name));
}

function dbErrorToSupplierError(dbError: DbError): SupplierError {
  return new SupplierError({ message: dbError.message });
}

const SELECT_ALL =
  "SELECT supplier_id, supplier_name, supplier_note, supplier_updated_at, supplier_sync_at FROM suppliers WHERE supplier_deleted_at IS NULL ORDER BY supplier_name COLLATE NOCASE ASC";

export const SupplierLive = Layer.effect(
  SupplierService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;
    const notify = yield* captureSyncTrigger();

    // Single source of truth for the list. Seeded empty so layer construction
    // stays synchronous; the first subscriber/read hydrates it.
    const suppliersRef = yield* SubscriptionRef.make<SupplierState[]>([]);
    let loaded = false;

    function loadAll(): Effect.Effect<SupplierState[], SupplierError> {
      return db.selectMany<SupplierRow>(SELECT_ALL).pipe(
        Effect.mapError(dbErrorToSupplierError),
        Effect.map((rows) => sortByName(rows.map(rowToSupplierState))),
      );
    }

    function hydrate(): Effect.Effect<void, SupplierError> {
      return Effect.gen(function* () {
        const suppliers = yield* loadAll();
        yield* SubscriptionRef.set(suppliersRef, suppliers);
        loaded = true;
      });
    }

    function ensureLoaded(): Effect.Effect<void, SupplierError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    function readSupplier(
      id: string,
    ): Effect.Effect<{ name: string; note: string } | null, SupplierError> {
      return db
        .selectMany<SupplierRow>(
          `SELECT supplier_id, supplier_name, supplier_note, supplier_updated_at, supplier_sync_at
           FROM suppliers WHERE supplier_id = $1 AND supplier_deleted_at IS NULL`,
          [id],
        )
        .pipe(
          Effect.mapError(dbErrorToSupplierError),
          Effect.map((rows) => {
            const row = rows[0];
            return row === undefined ? null : { name: row.supplier_name, note: row.supplier_note };
          }),
        );
    }

    function mutate(
      query: string,
      bindings: Binding[],
      event: ActivityInput,
    ): Effect.Effect<void, SupplierError> {
      // Every supplier write goes through here — the one place the live sync
      // triggers can hear about it (`notifySync`), and the event rides in the
      // same SQLite transaction as the row.
      return activity
        .execute(query, bindings, event)
        .pipe(Effect.mapError(dbErrorToSupplierError), Effect.zipRight(notify("supplier")));
    }

    return {
      get: {
        all() {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(suppliersRef)),
            Effect.map((suppliers) => suppliers.map(toSupplier)),
          );
        },
        unsync() {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(suppliersRef)),
            Effect.map((suppliers) => suppliers.filter((s) => s.syncAt === null).map(toSupplier)),
          );
        },
        // Hydrates on first subscribe (so `useStream` stays in `init` until the
        // rows arrive), then replays the current list and every change.
        changes: Stream.unwrap(
          ensureLoaded().pipe(
            Effect.as(
              suppliersRef.changes.pipe(Stream.map((suppliers) => suppliers.map(toSupplier))),
            ),
          ),
        ),
      },
      add(name, note) {
        return Effect.gen(function* () {
          const id = generateId();
          const now = Date.now();
          yield* mutate(
            `INSERT INTO suppliers (supplier_id, supplier_name, supplier_note, supplier_updated_at, supplier_sync_at, supplier_deleted_at)
             VALUES ($1, $2, $3, $4, null, null)`,
            [id, name, note, now],
            {
              action: "supplier.create",
              entity: "supplier",
              entityId: id,
              entityLabel: name,
              detail: { name, note },
            },
          );
          yield* SubscriptionRef.update(suppliersRef, (suppliers) =>
            sortByName([...suppliers, { id, name, note, updatedAt: now, syncAt: null }]),
          );
          return id;
        });
      },
      set: {
        info(id, info: SupplierInput) {
          return Effect.gen(function* () {
            const before = yield* readSupplier(id);
            if (before === null) return;
            const changes = diffFields(before, info, ["name", "note"]);
            if (!hasChanges(changes)) return;
            const now = Date.now();
            yield* mutate(
              `UPDATE suppliers SET supplier_name = $1, supplier_note = $2,
               supplier_sync_at = null, supplier_updated_at = max($3, supplier_updated_at + 1)
               WHERE supplier_id = $4`,
              [info.name, info.note, now, id],
              {
                action: "supplier.update",
                entity: "supplier",
                entityId: id,
                entityLabel: info.name,
                detail: { changes },
              },
            );
            yield* SubscriptionRef.update(suppliersRef, (suppliers) =>
              sortByName(
                suppliers.map((s) =>
                  s.id === id
                    ? { ...s, name: info.name, note: info.note, updatedAt: now, syncAt: null }
                    : s,
                ),
              ),
            );
          });
        },
      },
      delete: {
        byId(id) {
          return Effect.gen(function* () {
            const before = yield* readSupplier(id);
            if (before === null) return;
            const now = Date.now();
            // Soft delete, per migration-43: a tombstone rather than a row drop.
            yield* mutate(
              `UPDATE suppliers SET supplier_deleted_at = max($1, supplier_updated_at + 1),
               supplier_updated_at = max($1, supplier_updated_at + 1), supplier_sync_at = null
               WHERE supplier_id = $2`,
              [now, id],
              {
                action: "supplier.delete",
                entity: "supplier",
                entityId: id,
                entityLabel: before.name,
                detail: { name: before.name, note: before.note },
              },
            );
            yield* SubscriptionRef.update(suppliersRef, (suppliers) =>
              suppliers.filter((s) => s.id !== id),
            );
          });
        },
      },
      refresh: () => hydrate(),
    };
  }),
);
