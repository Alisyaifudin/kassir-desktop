import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { z } from "zod";
import { AuthError, AuthService, type User } from ".";
import { ActivityService } from "../activity";
import { CashierService } from "../cashier";
import { LocalStorageService } from "../local-storage";
import { log } from "~/lib/log";

const USER_KEY = "user";

const userSchema = z.object({
  id: z.string().nonempty(),
  name: z.string(),
  role: z.enum(["admin", "user"]),
});

function parseUser(value: unknown): User | null {
  const parsed = userSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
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

    // Persisted user, or null if missing/malformed. A malformed entry is
    // treated as signed out rather than crashing the app.
    function readStored(): Effect.Effect<User | null> {
      return storage.get<unknown>(USER_KEY).pipe(
        Effect.map(parseUser),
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

    function existsInDb(id: string): Effect.Effect<boolean, AuthError> {
      return cashiers.get.byId(id).pipe(
        Effect.as(true),
        Effect.catchTag("NotFound", () => Effect.succeed(false)),
        Effect.catchTag("CashierError", (error) => Effect.fail(toAuthError(error))),
      );
    }

    function hydrate(): Effect.Effect<void, AuthError> {
      return Effect.gen(function* () {
        const stored = yield* readStored();
        let user: User | null = null;

        if (stored !== null) {
          if (yield* existsInDb(stored.id)) {
            user = stored;
          } else {
            // Session points at a cashier that no longer exists — drop it.
            yield* storage.remove(USER_KEY).pipe(
              // If the pointer cannot be deleted, hydration keeps re-evaluating
              // a session pointing at a missing cashier — record it.
              Effect.catchTag("LocalStorageError", (error) =>
                Effect.sync(() =>
                  log.error(`auth: gagal menghapus sesi kedaluwarsa: ${error.message}`),
                ),
              ),
            );
          }
        }

        yield* activity.setActor(user);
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
          yield* activity.setActor(user);
          yield* SubscriptionRef.set(userRef, user);
          loaded = true;

          if (user !== null && previous === null) {
            yield* activity
              .record({
                action: "auth.login",
                entity: "auth",
                entityId: user.id,
                entityLabel: user.name,
                actor: { id: user.id, name: user.name, role: user.role },
                detail: { role: user.role },
              })
              .pipe(
                Effect.catchAll((error) =>
                  Effect.sync(() => log.error(`auth: gagal mencatat login: ${error.message}`)),
                ),
              );
          } else if (user === null && previous !== null) {
            const actor = { id: previous.id, name: previous.name, role: previous.role };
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
