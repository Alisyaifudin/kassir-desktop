import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer } from "effect";
import { makeTestLocalStorage } from "../local-storage/test-support";
import { ScrollService } from ".";
import { ScrollLive } from "./live";

function setup(seed: Record<string, unknown> = {}) {
  const storage = makeTestLocalStorage(seed);
  return {
    entries: storage.entries,
    layer: ScrollLive.pipe(Layer.provide(storage.layer)),
  };
}

function run<A>(
  layer: Layer.Layer<ScrollService>,
  program: (scroll: Context.Tag.Service<typeof ScrollService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const scroll = yield* ScrollService;
      return yield* program(scroll);
    }).pipe(Effect.provide(layer)),
  );
}

describe("ScrollService, phone slots", () => {
  test("persists under its own key and drops invalid offsets", async () => {
    const { entries, layer } = setup({
      "scroll-phone": { positions: { good: 120, zero: 0, neg: -4, nan: Number.NaN, str: "90" } },
    });

    expect(await run(layer, (scroll) => scroll.get("phone"))).toEqual({
      positions: { good: 120 },
    });

    await run(layer, (scroll) => scroll.set("phone", { positions: { a: 20, b: 40 } }));
    expect(entries.get("scroll-phone")).toEqual({ positions: { a: 20, b: 40 } });
  });

  test("caps the number of slots, keeping the newest last", async () => {
    const positions: Record<string, number> = {};
    for (let index = 0; index < 230; index += 1) positions[`slot-${index}`] = index + 1;
    const { layer } = setup({ "scroll-phone": { positions } });

    const stored = await run(layer, (scroll) => scroll.get("phone"));
    expect(Object.keys(stored.positions)).toHaveLength(200);
    expect(stored.positions["slot-229"]).toBe(230);
    expect(stored.positions["slot-10"]).toBeUndefined();
  });
});
