import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { NotFound } from "~/lib/effect-error";
import {
  effectivePermissions,
  normalizeGrants,
  validateGrants,
} from "~/lib/permissions";
import { generateId } from "~/lib/random";
import { PolicyError, PolicyService, type Policy, type PolicyInput } from ".";
import { ActivityService } from "../activity";
import { DatabaseService, type DbError, type Statement } from "../db";

type PolicyRow = {
  policy_id: string;
  policy_name: string;
  policy_description: string;
  policy_system: number;
  policy_updated_at: number;
  user_count: number;
};

type PermissionRow = {
  policy_id: string;
  permission_code: string;
};

const SELECT_POLICIES = `
  SELECT p.policy_id, p.policy_name, p.policy_description, p.policy_system,
         p.policy_updated_at,
         (SELECT COUNT(*) FROM cashiers c WHERE c.cashier_policy_id = p.policy_id) AS user_count
    FROM policies p
   WHERE p.policy_deleted_at IS NULL
   ORDER BY p.policy_system DESC, p.policy_name COLLATE NOCASE ASC`;

const SELECT_PERMISSIONS = `
  SELECT pp.policy_id, pp.permission_code
    FROM policy_permissions pp
    JOIN policies p ON p.policy_id = pp.policy_id
   WHERE p.policy_deleted_at IS NULL`;

function dbErrorToPolicyError(error: DbError): PolicyError {
  return new PolicyError({ message: error.message });
}

function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function normalizeDescription(raw: string): string {
  return raw.trim();
}

function nameError(name: string): string | null {
  if (name === "") return "Nama kebijakan wajib diisi.";
  if (name.length > 64) return "Nama kebijakan maksimal 64 karakter.";
  return null;
}

function descriptionError(description: string): string | null {
  if (description.length > 240) return "Deskripsi kebijakan maksimal 240 karakter.";
  return null;
}

export const PolicyLive = Layer.effect(
  PolicyService,
  Effect.gen(function* () {
    const db = yield* DatabaseService;
    const activity = yield* ActivityService;

    const policiesRef = yield* SubscriptionRef.make<Policy[]>([]);
    let loaded = false;

    function loadAll(): Effect.Effect<Policy[], PolicyError> {
      return Effect.gen(function* () {
        const [rows, permissions] = yield* Effect.all([
          db.selectMany<PolicyRow>(SELECT_POLICIES),
          db.selectMany<PermissionRow>(SELECT_PERMISSIONS),
        ]).pipe(Effect.mapError(dbErrorToPolicyError));

        const byPolicy = new Map<string, string[]>();
        for (const row of permissions) {
          const list = byPolicy.get(row.policy_id);
          if (list === undefined) byPolicy.set(row.policy_id, [row.permission_code]);
          else list.push(row.permission_code);
        }

        return rows.map((row) => ({
          id: row.policy_id,
          name: row.policy_name,
          description: row.policy_description,
          system: row.policy_system === 1,
          permissions: effectivePermissions(row.policy_id, byPolicy.get(row.policy_id) ?? []),
          userCount: Number(row.user_count),
          updatedAt: Number(row.policy_updated_at),
        }));
      });
    }

    function hydrate(): Effect.Effect<void, PolicyError> {
      return Effect.gen(function* () {
        const policies = yield* loadAll();
        yield* SubscriptionRef.set(policiesRef, policies);
        loaded = true;
      });
    }

    function refresh(): Effect.Effect<void, PolicyError> {
      return Effect.gen(function* () {
        const policies = yield* loadAll();
        yield* SubscriptionRef.set(policiesRef, policies);
        loaded = true;
      });
    }

    function ensureLoaded(): Effect.Effect<void, PolicyError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    function currentPolicies(): Effect.Effect<Policy[], PolicyError> {
      return ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(policiesRef)));
    }

    function findPolicy(id: string): Effect.Effect<Policy, PolicyError | NotFound> {
      return currentPolicies().pipe(
        Effect.flatMap((policies) => {
          const found = policies.find((policy) => policy.id === id);
          if (found !== undefined) return Effect.succeed(found);
          return Effect.fail(new NotFound({ message: "Kebijakan tidak ditemukan." }));
        }),
      );
    }

    function nameTaken(name: string, exceptId: string | null): Effect.Effect<boolean, PolicyError> {
      return currentPolicies().pipe(
        Effect.map((policies) =>
          policies.some(
            (policy) =>
              policy.id !== exceptId &&
              policy.name.toLocaleLowerCase("id-ID") === name.toLocaleLowerCase("id-ID"),
          ),
        ),
      );
    }

    function assertUniqueName(
      name: string,
      exceptId: string | null,
    ): Effect.Effect<void, PolicyError> {
      return nameTaken(name, exceptId).pipe(
        Effect.flatMap((taken) =>
          taken
            ? Effect.fail(new PolicyError({ message: "Nama kebijakan itu sudah dipakai." }))
            : Effect.void,
        ),
      );
    }

    function permissionStatements(policyId: string, codes: string[]): Statement[] {
      return codes.map((code) => ({
        sql: "INSERT INTO policy_permissions (policy_id, permission_code) VALUES ($1, $2)",
        bindings: [policyId, code],
      }));
    }

    function createPolicy(
      input: PolicyInput,
      event:
        | { action: "policy.create"; detail: Record<string, unknown> }
        | { action: "policy.duplicate"; detail: Record<string, unknown> },
    ): Effect.Effect<string, PolicyError> {
      return Effect.gen(function* () {
        const name = normalizeName(input.name);
        const description = normalizeDescription(input.description);
        const invalidName = nameError(name);
        if (invalidName !== null) {
          return yield* Effect.fail(new PolicyError({ message: invalidName }));
        }
        const invalidDescription = descriptionError(description);
        if (invalidDescription !== null) {
          return yield* Effect.fail(new PolicyError({ message: invalidDescription }));
        }
        const verified = validateGrants(input.permissions);
        if (!verified.ok) {
          return yield* Effect.fail(
            new PolicyError({ message: verified.error ?? "Izin tidak valid." }),
          );
        }

        yield* ensureLoaded();
        yield* assertUniqueName(name, null);

        const id = `pol_${generateId().toLowerCase()}`;
        const now = Date.now();
        const statements: Statement[] = [
          {
            sql: `INSERT INTO policies (
                    policy_id, policy_name, policy_description, policy_system,
                    policy_created_at, policy_updated_at, policy_deleted_at
                  ) VALUES ($1, $2, $3, 0, $4, $4, NULL)`,
            bindings: [id, name, description, now],
          },
          ...permissionStatements(id, verified.codes),
        ];

        yield* activity
          .tx(statements, {
            action: event.action,
            entity: "policy",
            entityId: id,
            entityLabel: name,
            detail: { ...event.detail, name, permissions: verified.codes.length },
          })
          .pipe(Effect.mapError(dbErrorToPolicyError));

        yield* refresh();
        return id;
      });
    }

    function uniqueCopyName(base: string): Effect.Effect<string, PolicyError> {
      return currentPolicies().pipe(
        Effect.map((policies) => {
          const existing = new Set(
            policies.map((policy) => policy.name.toLocaleLowerCase("id-ID")),
          );
          let name = `${base} (salinan)`;
          let suffix = 2;
          while (existing.has(name.toLocaleLowerCase("id-ID"))) {
            name = `${base} (salinan ${suffix})`;
            suffix += 1;
          }
          return name;
        }),
      );
    }

    return {
      get: {
        all: () => currentPolicies(),
        refresh: () => refresh(),
        byId: (id) => findPolicy(id),
        changes: Stream.unwrap(ensureLoaded().pipe(Effect.as(policiesRef.changes))),
      },
      add(input) {
        return createPolicy(input, { action: "policy.create", detail: {} });
      },
      set: {
        info(id, input) {
          return Effect.gen(function* () {
            const current = yield* findPolicy(id);
            if (current.system) {
              return yield* Effect.fail(
                new PolicyError({
                  message:
                    "Kebijakan bawaan tidak bisa diubah. Duplikat dulu untuk menyesuaikannya.",
                }),
              );
            }

            const name = normalizeName(input.name);
            const description = normalizeDescription(input.description);
            const invalidName = nameError(name);
            if (invalidName !== null) {
              return yield* Effect.fail(new PolicyError({ message: invalidName }));
            }
            const invalidDescription = descriptionError(description);
            if (invalidDescription !== null) {
              return yield* Effect.fail(new PolicyError({ message: invalidDescription }));
            }
            const verified = validateGrants(input.permissions);
            if (!verified.ok) {
              return yield* Effect.fail(
                new PolicyError({ message: verified.error ?? "Izin tidak valid." }),
              );
            }

            yield* assertUniqueName(name, id);
            const now = Date.now();
            const statements: Statement[] = [
              {
                sql: `UPDATE policies
                         SET policy_name = $1, policy_description = $2, policy_updated_at = $3
                       WHERE policy_id = $4`,
                bindings: [name, description, now, id],
              },
              {
                sql: "DELETE FROM policy_permissions WHERE policy_id = $1",
                bindings: [id],
              },
              ...permissionStatements(id, verified.codes),
              // Editing a preset refreshes every account that holds it; custom
              // accounts (cashier_policy_id IS NULL) keep their own permissions.
              {
                sql: "DELETE FROM cashier_permissions WHERE cashier_id IN (SELECT cashier_id FROM cashiers WHERE cashier_policy_id = $1)",
                bindings: [id],
              },
              {
                sql: `INSERT INTO cashier_permissions (cashier_id, permission_code)
                      SELECT c.cashier_id, pp.permission_code
                      FROM cashiers c
                      JOIN policy_permissions pp ON pp.policy_id = c.cashier_policy_id
                      WHERE c.cashier_policy_id = $1`,
                bindings: [id],
              },
            ];

            yield* activity
              .tx(statements, {
                action: "policy.update",
                entity: "policy",
                entityId: id,
                entityLabel: name,
                detail: { name, permissions: verified.codes.length },
              })
              .pipe(Effect.mapError(dbErrorToPolicyError));

            yield* refresh();
          });
        },
      },
      duplicate(id) {
        return Effect.gen(function* () {
          const source = yield* findPolicy(id);
          const name = yield* uniqueCopyName(source.name);
          // A copy of a system policy gets only grantable codes: super-admin
          // actions can never travel into a custom policy.
          const permissions = normalizeGrants(source.permissions);
          return yield* createPolicy(
            { name, description: source.description, permissions },
            { action: "policy.duplicate", detail: { from: id } },
          );
        });
      },
      delete: {
        byId(id) {
          return Effect.gen(function* () {
            const current = yield* findPolicy(id);
            if (current.system) {
              return yield* Effect.fail(
                new PolicyError({ message: "Kebijakan bawaan tidak bisa dihapus." }),
              );
            }
            if (current.userCount > 0) {
              return yield* Effect.fail(
                new PolicyError({
                  message: `Kebijakan ini masih dipakai ${current.userCount} pengguna. Pindahkan mereka ke kebijakan lain dulu.`,
                }),
              );
            }

            const now = Date.now();
            yield* activity
              .tx(
                [
                  {
                    sql: `UPDATE policies
                             SET policy_deleted_at = $1, policy_updated_at = $1
                           WHERE policy_id = $2`,
                    bindings: [now, id],
                  },
                ],
                {
                  action: "policy.delete",
                  entity: "policy",
                  entityId: id,
                  entityLabel: current.name,
                  detail: { name: current.name },
                },
              )
              .pipe(Effect.mapError(dbErrorToPolicyError));

            yield* refresh();
          });
        },
      },
    };
  }),
);
