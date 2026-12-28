import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { type Cashier, type CashierFull, CashierError, CashierService, type Role } from ".";
import { ActivityService, type ActivityInput } from "../activity";
import { diffFields } from "../activity/diff";
import { type Binding, type DbError, DatabaseService } from "../db";

type CashierRow = {
  cashier_id: string;
  cashier_name: string;
  cashier_role: Role;
};

type CashierWithHashRow = CashierRow & {
  cashier_hash: string;
};

function rowToCashier(row: CashierRow): Cashier {
  return {
    id: row.cashier_id,
    name: row.cashier_name,
    role: row.cashier_role,
  };
}

function rowToCashierFull(row: CashierWithHashRow): CashierFull {
  return {
    ...rowToCashier(row),
    hash: row.cashier_hash,
  };
}

function sortByName(cashiers: readonly Cashier[]): Cashier[] {
  return [...cashiers].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Store the canonical form of a name: trimmed, inner whitespace collapsed.
 *
 * Forms already trim the ends, but nothing collapsed "Budi  Santoso", which the
 * login picker, the day list and the receipt all have to render.
 */
function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function dbErrorToCashierError(dbError: DbError): CashierError {
  return new CashierError({ message: dbError.message });
}

const SELECT_ALL =
  "SELECT cashier_id, cashier_name, cashier_role FROM cashiers ORDER BY cashier_name COLLATE NOCASE ASC";

export const CashierLive = Layer.effect(
  CashierService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;

    // Single source of truth for the list. Seeded empty so layer construction
    // stays synchronous; the first subscriber/read hydrates it.
    const cashiersRef = yield* SubscriptionRef.make<Cashier[]>([]);
    let loaded = false;

    function loadAll(): Effect.Effect<Cashier[], CashierError> {
      return db
        .selectMany<CashierRow>(SELECT_ALL)
        .pipe(
          Effect.mapError(dbErrorToCashierError),
          Effect.map((rows) => sortByName(rows.map(rowToCashier))),
        );
    }

    function hydrate(): Effect.Effect<void, CashierError> {
      return Effect.gen(function* () {
        const cashiers = yield* loadAll();
        yield* SubscriptionRef.set(cashiersRef, cashiers);
        loaded = true;
      });
    }

    function ensureLoaded(): Effect.Effect<void, CashierError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    function readCashier(id: string): Effect.Effect<CashierRow | null, CashierError> {
      return db
        .selectMany<CashierRow>(
          "SELECT cashier_id, cashier_name, cashier_role FROM cashiers WHERE cashier_id = $1",
          [id],
        )
        .pipe(
          Effect.mapError(dbErrorToCashierError),
          Effect.map((rows) => rows[0] ?? null),
        );
    }

    function write(
      query: string,
      bindings: Binding[],
      event: ActivityInput,
    ): Effect.Effect<void, CashierError> {
      return activity.execute(query, bindings, event).pipe(Effect.mapError(dbErrorToCashierError));
    }

    return {
      get: {
        all() {
          return ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(cashiersRef)));
        },
        byId(id) {
          return db
            .selectOne<CashierWithHashRow>(
              "SELECT cashier_id, cashier_name, cashier_role, cashier_hash FROM cashiers WHERE cashier_id = $1",
              [id],
            )
            .pipe(
              Effect.catchTag("DbError", (error) => Effect.fail(dbErrorToCashierError(error))),
              Effect.map(rowToCashierFull),
            );
        },
        // Hydrates on first subscribe (so `useStream` stays in `init` until the
        // rows arrive), then replays the current list and every change.
        changes: Stream.unwrap(ensureLoaded().pipe(Effect.as(cashiersRef.changes))),
      },
      set: {
        name(id, name) {
          return Effect.gen(function* () {
            const next = normalizeName(name);
            const before = yield* readCashier(id);
            if (before === null || before.cashier_name === next) return;
            yield* write(
              "UPDATE cashiers SET cashier_name = $1 WHERE cashier_id = $2",
              [next, id],
              {
                action: "cashier.update",
                entity: "cashier",
                entityId: id,
                entityLabel: next,
                detail: {
                  changes: diffFields(
                    { name: before.cashier_name },
                    { name: next },
                    ["name"],
                  ),
                },
              },
            );
            yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
              sortByName(cashiers.map((c) => (c.id === id ? { ...c, name: next } : c))),
            );
          });
        },
        password(id, password) {
          return Effect.gen(function* () {
            const before = yield* readCashier(id);
            if (before === null) return;
            const actor = yield* activity.getActor();
            const self = actor !== null && actor.id === id;
            yield* write(
              "UPDATE cashiers SET cashier_hash = $1 WHERE cashier_id = $2",
              [password, id],
              {
                action: "cashier.password_update",
                entity: "cashier",
                entityId: id,
                entityLabel: before.cashier_name,
                detail: { self },
              },
            );
          });
        },
        role(id, role) {
          return Effect.gen(function* () {
            const before = yield* readCashier(id);
            if (before === null || before.cashier_role === role) return;
            yield* write(
              "UPDATE cashiers SET cashier_role = $1 WHERE cashier_id = $2",
              [role, id],
              {
                action: "cashier.update",
                entity: "cashier",
                entityId: id,
                entityLabel: before.cashier_name,
                detail: {
                  changes: diffFields(
                    { role: before.cashier_role },
                    { role },
                    ["role"],
                  ),
                },
              },
            );
            yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
              cashiers.map((c) => (c.id === id ? { ...c, role } : c)),
            );
          });
        },
      },
      delete(id) {
        return Effect.gen(function* () {
          const before = yield* readCashier(id);
          if (before === null) return;
          yield* write("DELETE FROM cashiers WHERE cashier_id = $1", [id], {
            action: "cashier.delete",
            entity: "cashier",
            entityId: id,
            entityLabel: before.cashier_name,
            detail: { name: before.cashier_name, role: before.cashier_role },
          });
          yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
            cashiers.filter((c) => c.id !== id),
          );
        });
      },
      add(cashier) {
        return Effect.gen(function* () {
          const name = normalizeName(cashier.name);
          yield* write(
            "INSERT INTO cashiers (cashier_id, cashier_name, cashier_role, cashier_hash) VALUES ($1, $2, $3, $4)",
            [cashier.id, name, cashier.role, cashier.hash],
            {
              action: "cashier.create",
              entity: "cashier",
              entityId: cashier.id,
              entityLabel: name,
              detail: { name, role: cashier.role },
            },
          );
          yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
            sortByName([...cashiers, { id: cashier.id, name, role: cashier.role }]),
          );
        });
      },
    };
  }),
);
