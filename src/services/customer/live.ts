import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { CustomerError, CustomerService, type Customer, type CustomerInput } from ".";
import { ActivityService, type ActivityInput } from "../activity";
import { diffFields, hasChanges } from "../activity/diff";
import { type Binding, type DbError, DatabaseService } from "../db";
import { generateId } from "~/lib/random";
import { captureSyncTrigger } from "../sync/trigger";

type CustomerRow = {
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  customer_updated_at: number;
  customer_sync_at: number | null;
};

// Internal state keeps sync bookkeeping even though the public contract only
// exposes `Customer`.
type CustomerState = Customer & { updatedAt: number; syncAt: number | null };

function rowToCustomerState(row: CustomerRow): CustomerState {
  return {
    id: row.customer_id,
    name: row.customer_name,
    phone: row.customer_phone,
    updatedAt: row.customer_updated_at,
    syncAt: row.customer_sync_at,
  };
}

function toCustomer({ id, name, phone }: CustomerState): Customer {
  return { id, name, phone };
}

function sortByName(customers: readonly CustomerState[]): CustomerState[] {
  return [...customers].sort((a, b) => a.name.localeCompare(b.name));
}

function dbErrorToCustomerError(dbError: DbError): CustomerError {
  return new CustomerError({ message: dbError.message });
}

const SELECT_ALL =
  "SELECT customer_id, customer_name, customer_phone, customer_updated_at, customer_sync_at FROM customers WHERE customer_deleted_at IS NULL ORDER BY customer_name COLLATE NOCASE ASC";

export const CustomerLive = Layer.effect(
  CustomerService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;
    const notify = yield* captureSyncTrigger();

    // Single source of truth for the list. Seeded empty so layer construction
    // stays synchronous; the first subscriber/read hydrates it.
    const customersRef = yield* SubscriptionRef.make<CustomerState[]>([]);
    let loaded = false;

    function loadAll(): Effect.Effect<CustomerState[], CustomerError> {
      return db.selectMany<CustomerRow>(SELECT_ALL).pipe(
        Effect.mapError(dbErrorToCustomerError),
        Effect.map((rows) => sortByName(rows.map(rowToCustomerState))),
      );
    }

    function hydrate(): Effect.Effect<void, CustomerError> {
      return Effect.gen(function* () {
        const customers = yield* loadAll();
        yield* SubscriptionRef.set(customersRef, customers);
        loaded = true;
      });
    }

    function ensureLoaded(): Effect.Effect<void, CustomerError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    function readCustomer(
      id: string,
    ): Effect.Effect<{ name: string; phone: string } | null, CustomerError> {
      return db
        .selectMany<CustomerRow>(
          `SELECT customer_id, customer_name, customer_phone, customer_updated_at, customer_sync_at
           FROM customers WHERE customer_id = $1 AND customer_deleted_at IS NULL`,
          [id],
        )
        .pipe(
          Effect.mapError(dbErrorToCustomerError),
          Effect.map((rows) => {
            const row = rows[0];
            return row === undefined ? null : { name: row.customer_name, phone: row.customer_phone };
          }),
        );
    }

    function mutate(
      query: string,
      bindings: Binding[],
      event: ActivityInput,
    ): Effect.Effect<void, CustomerError> {
      // Every customer write goes through here — the one place the live sync
      // triggers can hear about it (`notifySync`), and the event rides in the
      // same SQLite transaction as the row.
      return activity
        .execute(query, bindings, event)
        .pipe(Effect.mapError(dbErrorToCustomerError), Effect.zipRight(notify("customer")));
    }

    return {
      get: {
        all() {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(customersRef)),
            Effect.map((customers) => customers.map(toCustomer)),
          );
        },
        unsync() {
          return ensureLoaded().pipe(
            Effect.zipRight(SubscriptionRef.get(customersRef)),
            Effect.map((customers) => customers.filter((c) => c.syncAt === null).map(toCustomer)),
          );
        },
        // Hydrates on first subscribe (so `useStream` stays in `init` until the
        // rows arrive), then replays the current list and every change.
        changes: Stream.unwrap(
          ensureLoaded().pipe(
            Effect.as(
              customersRef.changes.pipe(Stream.map((customers) => customers.map(toCustomer))),
            ),
          ),
        ),
      },
      add(name, phone) {
        return Effect.gen(function* () {
          const id = generateId();
          const now = Date.now();
          yield* mutate(
            `INSERT INTO customers (customer_id, customer_name, customer_phone, customer_updated_at, customer_sync_at, customer_deleted_at)
             VALUES ($1, $2, $3, $4, null, null)`,
            [id, name, phone, now],
            {
              action: "customer.create",
              entity: "customer",
              entityId: id,
              entityLabel: name,
              detail: { name, phone },
            },
          );
          yield* SubscriptionRef.update(customersRef, (customers) =>
            sortByName([...customers, { id, name, phone, updatedAt: now, syncAt: null }]),
          );
          return id;
        });
      },
      set: {
        info(id, info: CustomerInput) {
          return Effect.gen(function* () {
            const before = yield* readCustomer(id);
            if (before === null) return;
            const changes = diffFields(before, info, ["name", "phone"]);
            if (!hasChanges(changes)) return;
            const now = Date.now();
            yield* mutate(
              `UPDATE customers SET customer_name = $1, customer_phone = $2,
               customer_sync_at = null, customer_updated_at = max($3, customer_updated_at + 1)
               WHERE customer_id = $4`,
              [info.name, info.phone, now, id],
              {
                action: "customer.update",
                entity: "customer",
                entityId: id,
                entityLabel: info.name,
                detail: { changes },
              },
            );
            yield* SubscriptionRef.update(customersRef, (customers) =>
              sortByName(
                customers.map((c) =>
                  c.id === id
                    ? { ...c, name: info.name, phone: info.phone, updatedAt: now, syncAt: null }
                    : c,
                ),
              ),
            );
          });
        },
      },
      delete: {
        byId(id) {
          return Effect.gen(function* () {
            const before = yield* readCustomer(id);
            if (before === null) return;
            const now = Date.now();
            // Soft delete, per migration-43: the old tombstone went into the
            // `graves` table, which that migration renamed away, so this write
            // used to fail outright.
            yield* mutate(
              `UPDATE customers SET customer_deleted_at = max($1, customer_updated_at + 1),
               customer_updated_at = max($1, customer_updated_at + 1), customer_sync_at = null
               WHERE customer_id = $2`,
              [now, id],
              {
                action: "customer.delete",
                entity: "customer",
                entityId: id,
                entityLabel: before.name,
                detail: { name: before.name, phone: before.phone },
              },
            );
            yield* SubscriptionRef.update(customersRef, (customers) =>
              customers.filter((c) => c.id !== id),
            );
          });
        },
      },
      refresh: () => hydrate(),
    };
  }),
);
