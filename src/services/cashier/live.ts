import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import type { NotFound } from "~/lib/effect-error";
import { CashierError, CashierService, type Cashier } from ".";
import { ActivityService, type ActivityInput } from "../activity";
import { diffFields } from "../activity/diff";
import { type Binding, type DbError, DatabaseService, type Statement } from "../db";
import { PolicyService } from "../policy";
import {
  CUSTOM_POLICY_ID,
  CUSTOM_POLICY_NAME,
  normalizeAccountGrants,
  validateGrants,
} from "~/lib/permissions";

type CashierRow = {
  cashier_id: string;
  cashier_name: string;
  cashier_policy_id: string | null;
  cashier_policy_name: string | null;
};

type CashierWithHashRow = CashierRow & {
  cashier_hash: string;
};

type CashierDbRow = CashierWithHashRow & {
  permissions: string[];
};

type PermissionRow = {
  cashier_id: string;
  permission_code: string;
};

function policyIdOf(row: CashierRow): string {
  return row.cashier_policy_id ?? CUSTOM_POLICY_ID;
}

function policyNameOf(row: CashierRow): string {
  return row.cashier_policy_id === null
    ? CUSTOM_POLICY_NAME
    : (row.cashier_policy_name ?? CUSTOM_POLICY_NAME);
}

function rowToCashier(row: CashierRow, permissions: string[]): Cashier {
  return {
    id: row.cashier_id,
    name: row.cashier_name,
    policyId: policyIdOf(row),
    policyName: policyNameOf(row),
    permissions,
  };
}

function sortByName(cashiers: readonly Cashier[]): Cashier[] {
  return [...cashiers].sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function dbErrorToCashierError(dbError: DbError): CashierError {
  return new CashierError({ message: dbError.message });
}

function samePermissions(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

const SELECT_COLUMNS = `
  c.cashier_id, c.cashier_name, c.cashier_policy_id,
  p.policy_name AS cashier_policy_name`;

const FROM_CASHIERS = `
  FROM cashiers c
  LEFT JOIN policies p ON p.policy_id = c.cashier_policy_id`;

const SELECT_ALL = `
  SELECT ${SELECT_COLUMNS}
  ${FROM_CASHIERS}
  ORDER BY c.cashier_name COLLATE NOCASE ASC`;

export const CashierLive = Layer.effect(
  CashierService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;
    const policies = yield* PolicyService;

    const cashiersRef = yield* SubscriptionRef.make<Cashier[]>([]);
    let loaded = false;

    function loadAll(): Effect.Effect<Cashier[], CashierError> {
      return Effect.gen(function* () {
        const [rows, permissionRows] = yield* Effect.all([
          db.selectMany<CashierRow>(SELECT_ALL),
          db.selectMany<PermissionRow>(
            "SELECT cashier_id, permission_code FROM cashier_permissions ORDER BY permission_code ASC",
          ),
        ]).pipe(Effect.mapError(dbErrorToCashierError));

        const byCashier = new Map<string, string[]>();
        for (const row of permissionRows) {
          const list = byCashier.get(row.cashier_id);
          if (list === undefined) byCashier.set(row.cashier_id, [row.permission_code]);
          else list.push(row.permission_code);
        }

        return [...rows]
          .map((row) =>
            rowToCashier(row, normalizeAccountGrants(byCashier.get(row.cashier_id) ?? [])),
          )
          .sort((a, b) => a.name.localeCompare(b.name));
      });
    }

    function hydrate(): Effect.Effect<void, CashierError> {
      return Effect.gen(function* () {
        const cashiers = yield* loadAll();
        yield* SubscriptionRef.set(cashiersRef, cashiers);
        loaded = true;
      });
    }

    function refresh(): Effect.Effect<void, CashierError> {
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

    function loadPermissions(id: string): Effect.Effect<string[], CashierError> {
      return db
        .selectMany<{ permission_code: string }>(
          "SELECT permission_code FROM cashier_permissions WHERE cashier_id = $1 ORDER BY permission_code ASC",
          [id],
        )
        .pipe(
          Effect.mapError(dbErrorToCashierError),
          Effect.map((rows) => normalizeAccountGrants(rows.map((row) => row.permission_code))),
        );
    }

    function readCashier(
      id: string,
    ): Effect.Effect<(CashierRow & { permissions: string[] }) | null, CashierError> {
      return Effect.gen(function* () {
        const rows = yield* db
          .selectMany<CashierRow>(`SELECT ${SELECT_COLUMNS} ${FROM_CASHIERS} WHERE c.cashier_id = $1`, [
            id,
          ])
          .pipe(Effect.mapError(dbErrorToCashierError));
        const row = rows[0];
        if (row === undefined) return null;
        const permissions = yield* loadPermissions(id);
        return { ...row, permissions };
      });
    }

    function readCashierWithHash(id: string): Effect.Effect<CashierDbRow, CashierError | NotFound> {
      return Effect.gen(function* () {
        const row = yield* db
          .selectOne<CashierWithHashRow>(
            `SELECT ${SELECT_COLUMNS}, c.cashier_hash ${FROM_CASHIERS} WHERE c.cashier_id = $1`,
            [id],
          )
          .pipe(
            Effect.catchTag("DbError", (error) => Effect.fail(dbErrorToCashierError(error))),
          );
        const permissions = yield* loadPermissions(id);
        return { ...row, permissions };
      });
    }

    function policyStatements(cashierId: string, codes: readonly string[]): Statement[] {
      return [
        {
          sql: "DELETE FROM cashier_permissions WHERE cashier_id = $1",
          bindings: [cashierId],
        },
        ...codes.map((code) => ({
          sql: "INSERT INTO cashier_permissions (cashier_id, permission_code) VALUES ($1, $2)",
          bindings: [cashierId, code],
        })),
      ];
    }

    function refreshPolicyCounts(): Effect.Effect<void> {
      return policies.get.refresh().pipe(Effect.catchAll(() => Effect.void));
    }

    function fetchPolicy(policyId: string): Effect.Effect<
      { id: string; name: string; permissions: string[] },
      CashierError
    > {
      return policies.get.byId(policyId).pipe(
        Effect.map((policy) => ({
          id: policy.id,
          name: policy.name,
          permissions: normalizeAccountGrants(policy.permissions),
        })),
        Effect.catchTag("NotFound", () =>
          Effect.fail(
            new CashierError({ message: "Kebijakan tidak ditemukan atau sudah dihapus." }),
          ),
        ),
        Effect.catchTag("PolicyError", (error) =>
          Effect.fail(new CashierError({ message: error.message })),
        ),
      );
    }

    function matchPolicy(
      codes: readonly string[],
    ): Effect.Effect<{ id: string; name: string } | null, CashierError> {
      return policies.get.all().pipe(
        Effect.mapError((error) => new CashierError({ message: error.message })),
        Effect.map((all) => {
          const found = all.find((policy) =>
            samePermissions(normalizeAccountGrants(policy.permissions), [...codes]),
          );
          return found === undefined ? null : { id: found.id, name: found.name };
        }),
      );
    }

    function write(
      query: string,
      bindings: Binding[],
      event: ActivityInput,
    ): Effect.Effect<void, CashierError> {
      return activity.execute(query, bindings, event).pipe(Effect.mapError(dbErrorToCashierError));
    }

    function writeStatements(
      statements: Statement[],
      event: ActivityInput,
    ): Effect.Effect<void, CashierError> {
      return activity.tx(statements, event).pipe(Effect.mapError(dbErrorToCashierError));
    }

    return {
      get: {
        all() {
          return ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(cashiersRef)));
        },
        refresh: () => refresh(),
        byId(id) {
          return readCashierWithHash(id).pipe(
            Effect.map((row) => ({
              id: row.cashier_id,
              name: row.cashier_name,
              policyId: policyIdOf(row),
              policyName: policyNameOf(row),
              permissions: row.permissions,
              hash: row.cashier_hash,
            })),
          );
        },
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
                  changes: diffFields({ name: before.cashier_name }, { name: next }, ["name"]),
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
        policy(id, policyId) {
          return Effect.gen(function* () {
            const before = yield* readCashier(id);
            if (before === null) return;

            let targetId: string | null;
            let targetName: string;
            let codes: string[];

            if (policyId === CUSTOM_POLICY_ID) {
              targetId = null;
              targetName = CUSTOM_POLICY_NAME;
              codes = before.permissions;
            } else {
              const policy = yield* fetchPolicy(policyId);
              targetId = policy.id;
              targetName = policy.name;
              codes = policy.permissions;
            }

            if (before.cashier_policy_id === targetId && samePermissions(before.permissions, codes)) {
              return;
            }

            const statements: Statement[] = [
              {
                sql: "UPDATE cashiers SET cashier_policy_id = $1 WHERE cashier_id = $2",
                bindings: [targetId, id],
              },
              ...(policyId === CUSTOM_POLICY_ID
                ? []
                : policyStatements(id, codes)),
            ];

            yield* writeStatements(statements, {
              action: "cashier.update",
              entity: "cashier",
              entityId: id,
              entityLabel: before.cashier_name,
              detail: {
                changes: diffFields(
                  { policy: policyNameOf(before) },
                  { policy: targetName },
                  ["policy"],
                ),
              },
            });

            yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
              cashiers.map((c) =>
                c.id === id
                  ? { ...c, policyId: targetId ?? CUSTOM_POLICY_ID, policyName: targetName, permissions: codes }
                  : c,
              ),
            );
            yield* refreshPolicyCounts();
          });
        },
        permissions(id, permissions) {
          return Effect.gen(function* () {
            const before = yield* readCashier(id);
            if (before === null) return;

            const verified = validateGrants(permissions);
            if (!verified.ok) {
              return yield* Effect.fail(
                new CashierError({ message: verified.error ?? "Izin tidak valid." }),
              );
            }
            const codes = verified.codes;
            const matched = yield* matchPolicy(codes);
            const targetId = matched?.id ?? null;
            const targetName = matched?.name ?? CUSTOM_POLICY_NAME;

            if (
              before.cashier_policy_id === targetId &&
              samePermissions(before.permissions, codes)
            ) {
              return;
            }

            const statements: Statement[] = [
              {
                sql: "UPDATE cashiers SET cashier_policy_id = $1 WHERE cashier_id = $2",
                bindings: [targetId, id],
              },
              ...policyStatements(id, codes),
            ];

            yield* writeStatements(statements, {
              action: "cashier.update",
              entity: "cashier",
              entityId: id,
              entityLabel: before.cashier_name,
              detail: {
                changes: diffFields(
                  { policy: policyNameOf(before) },
                  { policy: targetName },
                  ["policy"],
                ),
                permissions: { from: before.permissions, to: codes },
              },
            });

            yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
              cashiers.map((c) =>
                c.id === id
                  ? {
                      ...c,
                      policyId: targetId ?? CUSTOM_POLICY_ID,
                      policyName: targetName,
                      permissions: codes,
                    }
                  : c,
              ),
            );
            yield* refreshPolicyCounts();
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
            detail: { name: before.cashier_name, policy: policyNameOf(before) },
          });
          yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
            cashiers.filter((c) => c.id !== id),
          );
          yield* refreshPolicyCounts();
        });
      },
      add(cashier) {
        return Effect.gen(function* () {
          const name = normalizeName(cashier.name);

          let targetId: string | null;
          let targetName: string;
          let codes: string[];

          if (cashier.policyId === CUSTOM_POLICY_ID) {
            const verified = validateGrants(cashier.permissions);
            if (!verified.ok) {
              return yield* Effect.fail(
                new CashierError({ message: verified.error ?? "Izin tidak valid." }),
              );
            }
            const matched = yield* matchPolicy(verified.codes);
            targetId = matched?.id ?? null;
            targetName = matched?.name ?? CUSTOM_POLICY_NAME;
            codes = verified.codes;
          } else {
            const policy = yield* fetchPolicy(cashier.policyId);
            targetId = policy.id;
            targetName = policy.name;
            codes = policy.permissions;
          }

          const statements: Statement[] = [
            {
              sql: "INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash) VALUES ($1, $2, $3, $4)",
              bindings: [cashier.id, name, targetId, cashier.hash],
            },
            ...policyStatements(cashier.id, codes),
          ];

          yield* writeStatements(statements, {
            action: "cashier.create",
            entity: "cashier",
            entityId: cashier.id,
            entityLabel: name,
            detail: { name, policy: targetName },
          });

          yield* SubscriptionRef.update(cashiersRef, (cashiers) =>
            sortByName([
              ...cashiers,
              {
                id: cashier.id,
                name,
                policyId: targetId ?? CUSTOM_POLICY_ID,
                policyName: targetName,
                permissions: codes,
              },
            ]),
          );
          yield* refreshPolicyCounts();
        });
      },
    };
  }),
);
