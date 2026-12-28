import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer } from "effect";
import { ExtraService } from ".";
import { ActivityLive } from "../activity/live";
import { makeTestDatabase } from "../db/test-support";
import { makeTestStore } from "../store/test-support";
import { ExtraLive } from "./live";

/**
 * The charge catalog is read by the POS through `useExtraPresets`, and it is
 * ordered by name in SQL. A write used to re-read the whole table; the narrow
 * path re-reads the one charge and re-sorts locally, so the folded-in order must
 * match what a full re-read would have produced — otherwise the surcharge list
 * shuffles under the cashier's cursor after a rename.
 */
function run<A>(
  layer: Layer.Layer<ExtraService>,
  program: (extra: Context.Tag.Service<typeof ExtraService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const extra = yield* ExtraService;
      return yield* program(extra);
    }).pipe(Effect.provide(layer)),
  );
}

function makeSetup() {
  const { db, layer: dbLayer } = makeTestDatabase();
  const hidden = Layer.mergeAll(dbLayer, makeTestStore().layer);
  const activityLayer = ActivityLive.pipe(Layer.provide(hidden));
  const base = Layer.mergeAll(hidden, activityLayer);
  return { db, layer: ExtraLive.pipe(Layer.provide(base)), activityLayer };
}

function setup() {
  return makeSetup().layer;
}

const charge = (name: string) => ({ name, value: 1000, kind: "number" as const, flag: 0 });

describe("extra catalog after a narrow refresh", () => {
  test("a rename re-sorts the charge into its new place", async () => {
    const layer = setup();
    const names = await run(layer, (extra) =>
      Effect.gen(function* () {
        yield* extra.add(charge("Zakat"));
        const kirim = yield* extra.add(charge("Ongkir"));
        yield* extra.add(charge("Plastik"));
        yield* extra.set.info(kirim, charge("Aksesoris"));
        const items = yield* extra.get.all();
        return items.map((item) => item.name);
      }),
    );
    expect(names).toEqual(["Aksesoris", "Plastik", "Zakat"]);
  });

  test("a delete drops the charge without a full re-read", async () => {
    const layer = setup();
    const names = await run(layer, (extra) =>
      Effect.gen(function* () {
        yield* extra.add(charge("Zakat"));
        const plastik = yield* extra.add(charge("Plastik"));
        yield* extra.delete.byId(plastik);
        const items = yield* extra.get.all();
        return items.map((item) => item.name);
      }),
    );
    expect(names).toEqual(["Zakat"]);
  });

  test("create, update, no-op and delete emit the documented activity payloads", async () => {
    const { db, layer } = makeSetup();
    await run(layer, (extra) =>
      Effect.gen(function* () {
        const id = yield* extra.add(charge("Ongkir"));
        yield* extra.set.info(id, { ...charge("Ongkir Baru"), value: 2000 });
        yield* extra.set.info(id, { ...charge("Ongkir Baru"), value: 2000 });
        yield* extra.delete.byId(id);
      }),
    );

    const rows = db
      .query("SELECT action, detail FROM activity ORDER BY rowid ASC")
      .all() as Array<{ action: string; detail: string }>;
    expect(rows.map((row) => row.action)).toEqual([
      "extra.create",
      "extra.update",
      "extra.delete",
    ]);
    expect(JSON.parse(rows[0]!.detail)).toEqual({ name: "Ongkir", value: 1000, kind: "number" });
    expect(JSON.parse(rows[1]!.detail)).toEqual({
      changes: {
        name: { from: "Ongkir", to: "Ongkir Baru" },
        value: { from: 1000, to: 2000 },
      },
    });
    expect(JSON.parse(rows[2]!.detail)).toEqual({ name: "Ongkir Baru", value: 2000, kind: "number" });
  });

});
