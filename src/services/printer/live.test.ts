import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer, Stream } from "effect";
import { ActivityLive } from "../activity/live";
import { makeTestDatabase } from "../db/test-support";
import { makeTestStore } from "../store/test-support";
import { PrinterService, type Printer } from ".";
import { PrinterLive } from "./live";

/**
 * The chosen printer and paper width decide how the receipt PDF is laid out, so
 * a width that is not a positive number has to come back as the 80 mm default —
 * a layout step of 0 would fold every line at zero characters.
 */
function setup(seed: Record<string, unknown> = {}) {
  const { db, layer: dbLayer } = makeTestDatabase();
  const store = makeTestStore(seed);
  const hidden = Layer.mergeAll(dbLayer, store.layer);
  const activityLayer = ActivityLive.pipe(Layer.provide(hidden));
  return {
    db,
    entries: store.entries,
    layer: PrinterLive.pipe(Layer.provide(Layer.mergeAll(store.layer, activityLayer))),
  };
}

function run<A>(
  layer: Layer.Layer<PrinterService>,
  program: (printer: Context.Tag.Service<typeof PrinterService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const printer = yield* PrinterService;
      return yield* program(printer);
    }).pipe(Effect.provide(layer)),
  );
}

describe("PrinterService", () => {
  test("with nothing chosen, the receipt lays out for 80 mm and no printer", async () => {
    const { layer } = setup();
    expect(await run(layer, (printer) => printer.get())).toEqual({ name: "", width: 80 });
  });

  test("a saved printer is hydrated on the next launch", async () => {
    const { layer } = setup({ printer_name: "EPSON TM-T20", printer_width: 58 });

    expect(await run(layer, (printer) => printer.get())).toEqual({
      name: "EPSON TM-T20",
      width: 58,
    });
  });

  test("a save writes both fields under their store keys", async () => {
    const { entries, layer } = setup();
    const chosen: Printer = { name: "EPSON TM-T20", width: 58 };

    await run(layer, (printer) => printer.set(chosen));

    expect(entries.get("printer_name")).toBe("EPSON TM-T20");
    expect(entries.get("printer_width")).toBe(58);
    expect(await run(layer, (printer) => printer.get())).toEqual(chosen);
  });

  test("a width that cannot lay out a receipt falls back to 80 mm", async () => {
    for (const width of [0, -58, Number.NaN, Number.POSITIVE_INFINITY, "58", null]) {
      const { layer } = setup({ printer_width: width });
      expect((await run(layer, (printer) => printer.get())).width).toBe(80);
    }
  });

  test("a name that is not text falls back to no printer", async () => {
    const { layer } = setup({ printer_name: 5 });
    expect((await run(layer, (printer) => printer.get())).name).toBe("");
  });

  test("`changes` replays the value just saved", async () => {
    const { layer } = setup();
    const chosen: Printer = { name: "EPSON TM-T20", width: 58 };

    const head = await run(layer, (printer) =>
      Effect.gen(function* () {
        yield* printer.set(chosen);
        return yield* Stream.runHead(printer.changes);
      }),
    );

    expect(head._tag).toBe("Some");
    if (head._tag === "Some") expect(head.value).toEqual(chosen);
  });

  test("saving a changed printer logs setting.printer_update and a no-op save logs nothing", async () => {
    const { db, layer } = setup();
    const chosen: Printer = { name: "EPSON TM-T20", width: 58 };
    await run(layer, (printer) =>
      Effect.gen(function* () {
        yield* printer.set(chosen);
        yield* printer.set(chosen);
        yield* printer.set({ name: "EPSON TM-T20", width: 80 });
      }),
    );

    const rows = db
      .query("SELECT action, detail FROM activity ORDER BY rowid ASC")
      .all() as Array<{ action: string; detail: string }>;
    expect(rows.map((row) => row.action)).toEqual([
      "setting.printer_update",
      "setting.printer_update",
    ]);
    expect(JSON.parse(rows[0]!.detail)).toEqual({
      changes: {
        name: { from: "", to: "EPSON TM-T20" },
        width: { from: 80, to: 58 },
      },
    });
    expect(JSON.parse(rows[1]!.detail)).toEqual({
      changes: { width: { from: 58, to: 80 } },
    });
  });

});
