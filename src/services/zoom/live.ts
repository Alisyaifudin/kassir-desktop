import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Effect, Layer, SubscriptionRef } from "effect";
import { formatError } from "~/lib/utils";
import {
  capZoomForViewport,
  DEFAULT_ZOOM,
  ZOOM_LEVELS,
  ZoomError,
  ZoomService,
  iconScaleOf,
  type Zoom,
} from ".";
import { LocalStorageService } from "../local-storage";
import { log } from "~/lib/log";

/** localStorage key. One flat number on purpose: it is read before the app renders. */
const ZOOM_KEY = "zoom";

function parseZoom(value: unknown): Zoom {
  return ZOOM_LEVELS.find((level) => level === value) ?? DEFAULT_ZOOM;
}

export const ZoomLive = Layer.effect(
  ZoomService,
  Effect.gen(function* () {
    const storage = yield* LocalStorageService;

    // Hydrate once at build time, not on first read: `main.tsx` applies the level
    // before the first paint, and it has no await to spend on localStorage.
    const initialZoom = yield* storage.get<unknown>(ZOOM_KEY).pipe(
      Effect.map(parseZoom),
      Effect.catchTag("NotFound", () => Effect.succeed(DEFAULT_ZOOM)),
      // Same reporting rule as `applyToWebview` below: a zoom the operator set
      // that silently reverts to 100% is a real failure, not a first run.
      Effect.catchTag("LocalStorageError", (error) =>
        Effect.sync(() =>
          log.error(`zoom: gagal membaca level zoom tersimpan: ${error.message}`),
        ).pipe(Effect.as(DEFAULT_ZOOM)),
      ),
    );

    const zoomRef = yield* SubscriptionRef.make<Zoom>(initialZoom);
    // `appliedZoom` is the factor the webview is currently at, so the window's
    // *layout* width before zoom is `innerWidth * appliedZoom` (webview zoom
    // shrinks the CSS viewport like browser page zoom). The user preference is
    // remembered separately: a temporary narrow window snaps the effective zoom
    // down, and widening the window restores the preferred level.
    let appliedZoom: Zoom = DEFAULT_ZOOM;
    let preferredZoom: Zoom = initialZoom;
    let effectiveZoom: Zoom = initialZoom;

    /**
     * The one place the app touches the webview's own scale. The ACL has to grant
     * `core:webview:allow-set-webview-zoom` for this to do anything; without it
     * Tauri refuses the call, which is a real failure and is reported rather than
     * swallowed — a slider that moves while the screen stays small is worse than
     * an error message.
     */
    function applyToWebview(zoom: Zoom): Effect.Effect<void, ZoomError> {
      return Effect.tryPromise({
        try: () => getCurrentWebview().setZoom(zoom),
        catch: (error) =>
          new ZoomError({ message: `Gagal mengatur zoom tampilan: ${formatError(error)}` }),
      });
    }

    /**
     * Mirrors the level into CSS as `--icon-scale`, which `global.css` multiplies
     * every lucide stroke by. A webview zoom scales the whole coordinate system,
     * so an uncompensated stroke reads as a marker pen at 200%; a fully
     * compensated one reads as a hairline — see `iconScaleOf`. Only written once
     * the webview accepted the scale, so the glyphs never thin out for a zoom
     * that did not happen.
     */
    function mirrorToCss(zoom: Zoom): void {
      document.documentElement.style.setProperty("--icon-scale", String(iconScaleOf(zoom)));
    }

    /** Scale the webview and the icon strokes together — one change, never half. */
    function scale(zoom: Zoom): Effect.Effect<void, ZoomError> {
      return applyToWebview(zoom).pipe(Effect.zipRight(Effect.sync(() => mirrorToCss(zoom))));
    }

    function baseLayoutWidth(): number {
      if (typeof window === "undefined") return 0;
      const width = window.innerWidth;
      if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return 0;
      return width * appliedZoom;
    }

    function targetZoom(level: Zoom): Zoom {
      const width = baseLayoutWidth();
      if (width <= 0) return level;
      const cap = capZoomForViewport(width);
      return level <= cap ? level : cap;
    }

    function applyLevel(level: Zoom): Effect.Effect<void, ZoomError> {
      return scale(level).pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            appliedZoom = level;
            effectiveZoom = level;
          }),
        ),
        Effect.tap(() => SubscriptionRef.set(zoomRef, level)),
      );
    }

    // A window resize can make the current zoom too large for the available
    // width. Snap the effective scale down immediately; growing the window
    // again re-applies the operator's preferred level without rewriting it.
    //
    // The layer is built by `makeService` with a synchronous, immediately
    // closing scope, so this listener deliberately lives for the module/app
    // lifetime instead of being an acquireRelease finalizer (that finalizer ran
    // as soon as `makeService` returned, removing the listener before the first
    // resize). Replacing a previous handler also keeps HMR/test reloads from
    // stacking listeners.
    yield* Effect.sync(() => {
      if (typeof window === "undefined") return;
      const holder = window as unknown as { __kassirZoomResize?: () => void };
      if (holder.__kassirZoomResize !== undefined) {
        window.removeEventListener("resize", holder.__kassirZoomResize);
      }
      const handleResize = () => {
        const next = targetZoom(preferredZoom);
        if (next === effectiveZoom) return;
        void Effect.runPromise(applyLevel(next)).catch((error: unknown) =>
          log.error(`zoom: gagal menyesuaikan skala layar: ${formatError(error)}`),
        );
      };
      holder.__kassirZoomResize = handleResize;
      window.addEventListener("resize", handleResize);
    });

    return {
      get: () => SubscriptionRef.get(zoomRef),
      apply: () => Effect.suspend(() => applyLevel(targetZoom(preferredZoom))),
      set: (zoom) =>
        Effect.suspend(() => {
          const next = targetZoom(zoom);
          return applyLevel(next).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                preferredZoom = next;
              }),
            ),
            // Memory and webview first, disk second: the screen is already at the
            // new scale, so a refused write must not undo it. localStorage fails on
            // a full or disabled profile, and the operator would otherwise watch the
            // slider snap back for a reason they cannot act on.
            Effect.zipRight(
              storage
                .set(ZOOM_KEY, next)
                .pipe(Effect.mapError((error) => new ZoomError({ message: error.message }))),
            ),
          );
        }),
      changes: zoomRef.changes,
    };
  }),
);
