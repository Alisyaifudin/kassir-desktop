import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Context, Effect, Layer, Option, Stream } from "effect";
import { makeTestLocalStorage } from "../local-storage/test-support";
import { DEFAULT_ZOOM, ZoomService } from ".";
import { scopedModuleMock } from "../../../test/real-modules";

/**
 * The interface scale lives in two places: localStorage, which is the preference
 * for the next launch, and the webview's own scale, which is what the operator
 * sees now. These tests pin both — the boot-time apply, the persist, and the two
 * ways a change can go wrong (a webview that refuses it, a storage that is full).
 */
const applied: number[] = [];
let refused: string | null = null;

scopedModuleMock("@tauri-apps/api/webview", {
  getCurrentWebview: () => ({
    setZoom: async (zoom: number) => {
      if (refused !== null) throw new Error(refused);
      applied.push(zoom);
    },
  }),
});

// Imported after the mock: a static import would load the real webview module.
const { ZoomLive } = await import("./live");

function setup(seed: Record<string, unknown> = {}) {
  const storage = makeTestLocalStorage(seed);
  return {
    entries: storage.entries,
    state: storage.state,
    layer: ZoomLive.pipe(Layer.provide(storage.layer)),
  };
}

function run<A>(
  layer: Layer.Layer<ZoomService>,
  program: (zoom: Context.Tag.Service<typeof ZoomService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const zoom = yield* ZoomService;
      return yield* program(zoom);
    }).pipe(Effect.provide(layer)),
  );
}

/** The factor `global.css` multiplies lucide strokes by, as the service wrote it. */
function iconScale(): number {
  return Number(document.documentElement.style.getPropertyValue("--icon-scale"));
}

const originalInnerWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
}

beforeEach(() => {
  applied.length = 0;
  refused = null;
  document.documentElement.style.removeProperty("--icon-scale");
  // Most cases exercise a desktop window where every zoom level fits.
  setViewportWidth(1440);
});

afterAll(() => {
  if (originalInnerWidth !== undefined) {
    Object.defineProperty(window, "innerWidth", originalInnerWidth);
  }
});

describe("ZoomService", () => {
  test("with nothing stored the interface opens at 100%", async () => {
    const { layer } = setup();

    expect(await run(layer, (zoom) => zoom.get())).toBe(DEFAULT_ZOOM);
    expect(DEFAULT_ZOOM).toBe(1);
  });

  test("a stored level is what the first read returns", async () => {
    expect(await run(setup({ zoom: 1.5 }).layer, (zoom) => zoom.get())).toBe(1.5);
    expect(await run(setup({ zoom: 1.75 }).layer, (zoom) => zoom.get())).toBe(1.75);
  });

  test("a stored value that is not one of the four levels falls back to 100%", async () => {
    // 2 is the level the app used to offer: it is now out of the allow-list, so a
    // machine that saved it opens at 100% rather than at a scale the layout no
    // longer holds.
    for (const stored of [0.5, 2, 3, "big", "1.5", null, { zoom: 2 }]) {
      const { layer } = setup({ zoom: stored });

      expect(await run(layer, (zoom) => zoom.get())).toBe(DEFAULT_ZOOM);
    }
  });

  test("boot applies the stored level to the webview", async () => {
    const { layer } = setup({ zoom: 1.75 });

    await run(layer, (zoom) => zoom.apply());

    expect(applied).toEqual([1.75]);
    // `global.css` multiplies every lucide stroke by this: at 175% the glyph
    // grows but its outline grows by √1.75 instead of by 1.75, which is between
    // the two wrong answers (a marker pen, or a hairline).
    expect(iconScale()).toBeCloseTo(1 / Math.sqrt(1.75), 5);
  });

  test("a phone-sized window clamps a stored 175% down to 100%", async () => {
    setViewportWidth(390);
    const { layer } = setup({ zoom: 1.75 });

    await run(layer, (zoom) => zoom.apply());

    expect(applied).toEqual([1]);
    expect(iconScale()).toBeCloseTo(1, 5);
  });

  test("a small window snaps a requested high zoom to the level that fits", async () => {
    setViewportWidth(390);
    const { entries, layer } = setup();

    await run(layer, (zoom) => zoom.set(1.75));

    expect(applied).toEqual([1]);
    expect(entries.get("zoom")).toBe(1);
  });

  test("an 800px window keeps the largest level that still leaves 480px of layout", async () => {
    setViewportWidth(800);
    const { layer } = setup({ zoom: 1.75 });

    await run(layer, (zoom) => zoom.apply());

    expect(applied).toEqual([1.5]);
  });

  test("resizing the window down snaps the applied zoom and growing restores it", async () => {
    const { layer } = setup({ zoom: 1.75 });

    const seen = await run(layer, (zoom) =>
      Effect.gen(function* () {
        yield* zoom.apply();
        const afterApply = [...applied];
        setViewportWidth(390);
        window.dispatchEvent(new Event("resize"));
        yield* Effect.sleep("20 millis");
        const afterShrink = [...applied];
        setViewportWidth(1440);
        window.dispatchEvent(new Event("resize"));
        yield* Effect.sleep("20 millis");
        return { afterApply, afterShrink, afterGrow: [...applied] };
      }),
    );

    expect(seen.afterApply).toEqual([1.75]);
    expect(seen.afterShrink).toEqual([1.75, 1.25]);
    expect(seen.afterGrow).toEqual([1.75, 1.25, 1.75]);
  });

  test("a chosen level is applied, persisted, and read back on the next launch", async () => {
    const { entries, layer } = setup();

    await run(layer, (zoom) => zoom.set(1.5));

    expect(applied).toEqual([1.5]);
    expect(iconScale()).toBeCloseTo(1 / Math.sqrt(1.5), 5);
    expect(entries.get("zoom")).toBe(1.5);
    expect(await run(layer, (zoom) => zoom.get())).toBe(1.5);

    // Next launch: a fresh layer over the same storage.
    const next = makeTestLocalStorage(Object.fromEntries(entries));
    const nextLayer = ZoomLive.pipe(Layer.provide(next.layer));
    expect(await run(nextLayer, (zoom) => zoom.get())).toBe(1.5);
  });

  test("the change is echoed to subscribers", async () => {
    const { layer } = setup({ zoom: 1.5 });

    const first = await run(layer, (zoom) => Stream.runHead(zoom.changes));

    expect(Option.getOrNull(first)).toBe(1.5);
  });

  test("a webview that refuses the scale fails and leaves the preference alone", async () => {
    refused = "zoom tidak diizinkan";
    const { entries, layer } = setup();

    const result = await run(layer, (zoom) => Effect.either(zoom.set(1.75)));

    expect(result._tag).toBe("Left");
    expect(entries.has("zoom")).toBe(false);
    // The icon strokes must not thin out for a zoom the webview never applied.
    expect(document.documentElement.style.getPropertyValue("--icon-scale")).toBe("");
    expect(await run(layer, (zoom) => zoom.get())).toBe(DEFAULT_ZOOM);
  });

  test("a full storage still zooms this session, and says the write failed", async () => {
    const { entries, state, layer } = setup();
    state.failure = "local storage penuh";

    const result = await run(layer, (zoom) =>
      Effect.gen(function* () {
        const either = yield* Effect.either(zoom.set(1.75));
        // Same session: the level the webview is at, read back from the service.
        return { either, current: yield* zoom.get() };
      }),
    );

    expect(result.either._tag).toBe("Left");
    expect(applied).toEqual([1.75]);
    expect(entries.has("zoom")).toBe(false);
    expect(result.current).toBe(1.75);
  });
});
