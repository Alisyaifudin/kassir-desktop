import { Layer } from "effect";
import type { DatabaseService } from "../db";
import { makeTestDatabase } from "../db/test-support";
import { makeTestStore } from "../store/test-support";
import { ActivityLive } from "./live";

/**
 * `ActivityLive` over an in-memory database + store, the pair it needs.
 *
 * Domain service tests that now write activity events provide this layer next
 * to their own (`ServiceLive.pipe(Layer.provide(activity.layer))`). The raw
 * `db` handle is exposed so a test can seed rows or assert what really landed.
 */
export function makeTestActivity(seed: Record<string, unknown> = {}) {
  const db = makeTestDatabase();
  const store = makeTestStore(seed);
  const layer = ActivityLive.pipe(Layer.provide(Layer.mergeAll(db.layer, store.layer)));
  return { db, store, layer };
}

/**
 * The same `ActivityLive` over a test's existing database layer (and a fresh
 * in-memory store). Tests that build `ProductLive` / `RecordLive` over their own
 * `makeTestDatabase()` use this so the activity rows land in that database.
 */
export function activityOver(dbLayer: Layer.Layer<DatabaseService>) {
  return ActivityLive.pipe(Layer.provide(Layer.mergeAll(dbLayer, makeTestStore().layer)));
}
