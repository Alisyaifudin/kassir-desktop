/**
 * Handles on the real modules a test may stub with `mock.module`.
 *
 * Bun keeps a `mock.module` registration for the rest of the run and
 * `mock.restore()` does not take it back (oven-sh/bun#31319, reproduced on
 * 1.3.14 and 1.4.5). A file that replaces a whole module therefore hands its
 * fragment to every file that runs after it — a two-key `~/services` stub is how
 * `src/pages/Record/z-Record/List.test.tsx` started dying with
 * `undefined is not an object (evaluating 'service.scroll.get')`.
 *
 * The preload imports this module before any test file, so these namespaces are
 * the real ones. A file should stub an *export* (a spy on the live object) and
 * keep the rest of the module real; where it must replace the whole module, it
 * spreads the real namespace underneath and overrides the one member it is about.
 *
 * `~/services` is deliberately absent: `src/services/index.ts` binds
 * `globalThis.__KASSIR_SERVICE__` at import time, and an early import here would
 * bake in the Tauri service before a test can offer its own. Importing the seam
 * itself is safe — it installs the proxy and nothing else — and doing it here
 * means every file binds that proxy no matter which one loads first.
 */
import { afterAll, mock } from "bun:test";
import "~/integration/service-proxy";

const image = await import("~/lib/image");
const sonner = await import("sonner");
const useUser = await import("~/hooks/use-user");
const useDeviceId = await import("~/hooks/use-device-id");
const searchResults = await import("~/components/cart/z-SearchResults");
const extraPresets = await import("~/components/cart/use-extra-presets");
const printReceipt = await import("~/pages/Record/Item/z-Receipt/program-print-receipt");
const recordSource = await import("~/pages/Record/Search/source");
const tauriCore = await import("@tauri-apps/api/core");
const tauriLog = await import("@tauri-apps/plugin-log");
const tauriFs = await import("@tauri-apps/plugin-fs");
const tauriPath = await import("@tauri-apps/api/path");
const tauriWebview = await import("@tauri-apps/api/webview");

const modules = {
  "~/lib/image": image,
  sonner,
  "~/hooks/use-user": useUser,
  "~/hooks/use-device-id": useDeviceId,
  "~/components/cart/z-SearchResults": searchResults,
  "~/components/cart/use-extra-presets": extraPresets,
  "~/pages/Record/Item/z-Receipt/program-print-receipt": printReceipt,
  "~/pages/Record/Search/source": recordSource,
  "@tauri-apps/api/core": tauriCore,
  "@tauri-apps/plugin-log": tauriLog,
  "@tauri-apps/plugin-fs": tauriFs,
  "@tauri-apps/api/path": tauriPath,
  "@tauri-apps/api/webview": tauriWebview,
};

export type StubbedModule = keyof typeof modules;

/** The real namespace, to spread into a stub or to spy on. */
export function realModule<K extends StubbedModule>(specifier: K): (typeof modules)[K] {
  return modules[specifier];
}

type Namespace = Record<string, unknown>;

type Overrides<K extends StubbedModule> = Partial<Record<keyof (typeof modules)[K], unknown>>;

/**
 * Replace a module for one file, then put the real one back when the file ends.
 *
 * Bun keeps `mock.module` registrations for the whole run and `mock.restore()`
 * does not undo them (oven-sh/bun#31319), so a bare replacement leaks its stub
 * into every later file. The merged exports wrap each overridden function so
 * once the file's `afterAll` fires it delegates to the real export again.
 */
export function scopedModuleMock<K extends StubbedModule>(
  specifier: K,
  overrides: Overrides<K>,
): void {
  const real = modules[specifier] as Namespace;
  const active = { on: true };
  const merged: Namespace = { ...real };
  for (const [key, value] of Object.entries(overrides as Namespace)) {
    const original = real[key];
    if (typeof value === "function" && typeof original === "function") {
      const fake = value;
      const truth = original;
      merged[key] = function (this: unknown, ...args: unknown[]) {
        if (!active.on) return truth.apply(this, args);
        return fake.apply(this, args);
      };
    } else {
      merged[key] = value;
    }
  }
  mock.module(specifier, () => merged);
  afterAll(() => {
    active.on = false;
  });
}
