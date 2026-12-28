import { Effect, Layer, Stream, SubscriptionRef } from "effect";
import { PrinterError, PrinterService, type Printer } from ".";
import { ActivityService } from "../activity";
import { diffFields, hasChanges } from "../activity/diff";
import { StoreService } from "../store";
import { log } from "~/lib/log";

const KEY = {
  name: "printer_name",
  width: "printer_width",
} as const;

const DEFAULT_PRINTER: Printer = {
  name: "",
  width: 80,
};

function toText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toWidth(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 80;
}

export const PrinterLive = Layer.effect(
  PrinterService,
  Effect.gen(function* () {
    const store = yield* StoreService;
    const activity = yield* ActivityService;

    // Single source of truth; the first read/subscribe hydrates from the store.
    const printerRef = yield* SubscriptionRef.make<Printer>(DEFAULT_PRINTER);
    let loaded = false;

    function readField(key: string): Effect.Effect<unknown, PrinterError> {
      return store.get<unknown>(key).pipe(
        Effect.catchTag("NotFound", () => Effect.succeed(undefined)),
        Effect.catchTag("StoreError", (error) =>
          Effect.fail(new PrinterError({ message: error.message })),
        ),
      );
    }

    function writeField(key: string, value: unknown): Effect.Effect<void, PrinterError> {
      return store
        .set(key, value)
        .pipe(Effect.mapError((error) => new PrinterError({ message: error.message })));
    }

    function load(): Effect.Effect<Printer, PrinterError> {
      return Effect.gen(function* () {
        const [name, width] = yield* Effect.all([readField(KEY.name), readField(KEY.width)]);
        return { name: toText(name), width: toWidth(width) };
      });
    }

    function hydrate(): Effect.Effect<void, PrinterError> {
      return Effect.gen(function* () {
        const printer = yield* load();
        yield* SubscriptionRef.set(printerRef, printer);
        loaded = true;
      });
    }

    function ensureLoaded(): Effect.Effect<void, PrinterError> {
      return Effect.gen(function* () {
        if (loaded) return;
        yield* hydrate();
      });
    }

    return {
      get: () => ensureLoaded().pipe(Effect.zipRight(SubscriptionRef.get(printerRef))),
      set: (printer) =>
        Effect.gen(function* () {
          yield* ensureLoaded();
          const previous = yield* SubscriptionRef.get(printerRef);
          const changes = diffFields(
            { name: previous.name, width: previous.width },
            { name: printer.name, width: printer.width },
            ["name", "width"],
          );
          if (!hasChanges(changes)) return;
          yield* Effect.all([
            writeField(KEY.name, printer.name),
            writeField(KEY.width, printer.width),
          ]);
          yield* SubscriptionRef.set(printerRef, printer);
          loaded = true;
          // Store writes are not a SQL transaction; the audit row is best-effort
          // and must not fail the save that already succeeded.
          yield* activity
            .record({
              action: "setting.printer_update",
              entity: "setting",
              entityId: "printer",
              entityLabel: printer.name === "" ? "Printer" : printer.name,
              detail: { changes },
            })
            .pipe(
              Effect.catchAll((error) =>
                Effect.sync(() =>
                  log.error(`printer: gagal mencatat perubahan pengaturan: ${error.message}`),
                ),
              ),
            );
        }),
      changes: Stream.unwrap(ensureLoaded().pipe(Effect.as(printerRef.changes))),
    };
  }),
);
