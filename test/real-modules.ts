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
import "~/integration/service-proxy";

const image = await import("~/lib/image");
const sonner = await import("sonner");

const modules = {
  "~/lib/image": image,
  sonner,
};

export type StubbedModule = keyof typeof modules;

/** The real namespace, to spread into a stub or to spy on. */
export function realModule<K extends StubbedModule>(specifier: K): (typeof modules)[K] {
  return modules[specifier];
}
