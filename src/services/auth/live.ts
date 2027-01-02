import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { z } from "zod";
import { AuthError, AuthService, type User } from ".";
import { ActivityService } from "../activity";
import { CashierService } from "../cashier";
import { LocalStorageService } from "../local-storage";
import { log } from "~/lib/log";

const USER_KEY = "user";

/**
 * The stored session is a pointer to a cashier, never the authority for its
 * permissions. Old builds stored `{ id, name, role }`; those entries still have
 * an `id`, so they upgrade by re-reading the cashier and its policy from SQLite
 * on the next launch.
 */
const storedSessionSchema = z.object({ id: z.string().nonempty() });

function readStoredId(value: unknown): string | null {
  const parsed = storedSessionSchema.safeParse(value);
  return parsed.success ? parsed.data.id : null;
}

function toAuthError(error: { message: string }): AuthError {
  return new AuthError({ message: error.message });
}

export const AuthLive = Layer.effect(
  AuthService,
  Effect.gen(function* () {
    const storage = yield* LocalStorageService;
    const cashiers = yield* CashierService;
    // Mirrors the session into the activity service so every domain write
    // snapshots the right actor without threading it through each call.
    const activity = yield* ActivityService;

    // Single source of truth for the session; the first get/subscribe hydrates.
    const userRef = yield* SubscriptionRef.make<User | null>(null);
    let loaded = false;

    function setSessionActor(user: User | null): Effect.Effect<void> {
      return activity.setActor(
        user === null ? null : { id: user.id, name: user.name, role: user.policyName },
      );
    }

    // Persisted session id, or null if missing/malformed. A malformed entry is
    // treated as signed out rather than crashing the app.
    function readStoredIdEffect(): Effect.Effect<string | null> {
      return storage.get<unknown>(USER_KEY).pipe(
        Effect.map(readStoredId),
        Effect.catchTag("NotFound", () => Effect.succeed(null)),
        // A failing store reads as "signed out" — indistinguishable from a
        // fresh install — so the failure is recorded before the fallback.
        Effect.catchTag("LocalStorageError", (error) =>
          Effect.sync(() => log.error(`auth: gagal membaca sesi tersimpan: ${error.message}`)).pipe(
            Effect.as(null),
          ),
        ),
      );
    }

    function eraseStored(): Effect.Effect<void> {
      return storage.remove(USER_KEY).pipe(
        Effect.catchTag("LocalStorageError", (error) =>
          Effect.sync(() =>
            log.error(`auth: gagal menghapus sesi kedaluwarsa: ${error.message}`),
          ),
        ),
      );
    }

    function resolveUser(id: string): Effect.Effect<User | null, AuthError> {
      return Effect.gen(function* () {
        const cashier = yield* cashiers.get.byId(id).pipe(
          Effect.map((found) => found),
          Effect.catchTag("NotFound", () => Effect.succeed(null)),
          Effect.catchTag("CashierError", (error) => Effect.fail(toAuthError(error))),
        );
        if (cashier === null) return null;

        return {
          id: cashier.id,
          name: cashier.name,
          policyId: cashier.policyId,
          policyName: cashier.policyName,
          permissions: cashier.permissions,
        } satisfies User;
      });
    }

    function hydrate(): Effect.Effect<void, AuthError> {
      return Effect.gen(function* () {
        const storedId = yield* readStoredIdEffect();
        let user: User | null = null;

        if (storedId !== null) {
          user = yield* resolveUser(storedId);
          if (user !== null) {
            // Persist the current shape (and a policy change made while signed
            // out) so the next launch starts from the same session.
            yield* storage.set(USER_KEY, user).pipe(
              Effect.catchTag("LocalStorageError", (error) =>
                Effect.sync(() =>
                  log.error(`auth: gagal menyegarkan sesi tersimpan: ${error.message}`),
                ),
              ),
            );
          } else {
            // Session points at a cashier that no longer exists — drop it.
            yield* eraseStored();
          }
        }

        yield* setSessionActor(user);
        yield* SubscriptionRef.set(userRef, user);
        loaded = true;
      });
    }

    function ensureLoaded(): Effect.Effect<void, AuthError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    return {
      get: () => ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(userRef))),
      set: (user) =>
        Effect.gen(function* () {
          yield* ensureLoaded();
          const previous = yield* SubscriptionRef.get(userRef);
          if (user === null) {
            yield* storage.remove(USER_KEY).pipe(Effect.mapError(toAuthError));
          } else {
            yield* storage.set(USER_KEY, user).pipe(Effect.mapError(toAuthError));
          }
          // The logout event carries the user being signed out: clear the
          // session actor only after reading it, then pass it explicitly.
          yield* setSessionActor(user);
          yield* SubscriptionRef.set(userRef, user);
          loaded = true;

          if (user !== null && previous === null) {
            yield* activity
              .record({
                action: "auth.login",
                entity: "auth",
                entityId: user.id,
                entityLabel: user.name,
                actor: { id: user.id, name: user.name, role: user.policyName },
                detail: { role: user.policyName },
              })
              .pipe(
                Effect.catchAll((error) =>
                  Effect.sync(() => log.error(`auth: gagal mencatat login: ${error.message}`)),
                ),
              );
          } else if (user === null && previous !== null) {
            const actor = { id: previous.id, name: previous.name, role: previous.policyName };
            yield* activity
              .record({
                action: "auth.logout",
                entity: "auth",
                entityId: actor.id,
                entityLabel: actor.name,
                actor,
                detail: { role: actor.role },
              })
              .pipe(
                Effect.catchAll((error) =>
                  Effect.sync(() => log.error(`auth: gagal mencatat logout: ${error.message}`)),
                ),
              );
          }
        }),
      // Hydrates on first subscribe so `useStream` stays `init` until the
      // session is verified, then replays the current user and every change.
      changes: Stream.unwrap(ensureLoaded().pipe(Effect.as(userRef.changes))),
    };
  }),
);
