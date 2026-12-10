import type { AppService } from "~/services/wiring";
import { appLive, makeService } from "~/services/wiring";
import { afterAll } from "bun:test";

/**
 * The one seam the integration tests use to hand the pages a service.
 *
 * `src/services/index.ts` resolves `globalThis.__KASSIR_SERVICE__` at import time
 * (the same hook the e2e harness uses), and components import that module
 * directly. A test cannot replace the binding afterwards, so the bind is a
 * stable proxy: it is installed once, before any page import, and resolves every
 * property against the service of the test that is running.
 *
 * Keeping the target in a `globalThis` slot rather than this module's scope is
 * deliberate: bun caches `~/services` (and therefore the bound proxy) across test
 * files, and a second file's module instance would otherwise set a value the
 * pages never read.
 */
type Resolver = {
  __KASSIR_SERVICE__?: AppService;
  __KASSIR_TEST_SERVICE__?: AppService;
};

const scope = globalThis as unknown as Resolver;

/**
 * What the pages read when nothing is offered: the app's own service.
 *
 * Built on first use, not at import. The integration tests offer theirs before
 * any page renders, and a unit suite that never touches the seam should not
 * build layers nobody asked for.
 */
let fallback: AppService | null = null;
function resolve(): AppService {
  const offered = scope.__KASSIR_TEST_SERVICE__;
  if (offered !== undefined) return offered;
  fallback ??= makeService(appLive);
  return fallback;
}

const proxy = new Proxy({} as AppService, {
  get: (_target, key) => resolve()[key as keyof AppService],
});

scope.__KASSIR_SERVICE__ = proxy;

/** Point the pages at the service built for the current test. */
export function offerService(service: AppService): AppService {
  scope.__KASSIR_TEST_SERVICE__ = service;
  return service;
}

/** The service the pages are reading right now: the offered one, else the app's own. */
export function currentService(): AppService {
  return resolve();
}

/** Forget the offered service, so the pages read the app's own again. */
export function restoreService(): void {
  delete scope.__KASSIR_TEST_SERVICE__;
}

/** One restore per file: `afterAll` runs at the end of the file that armed it. */
let armed = false;

/**
 * Offer a *fragment* of the app service for one test file, then put the app
 * back when the file ends.
 *
 * This replaces `mock.module("~/services", () => ({ service: … }))`, which a
 * test file cannot safely do: Bun keeps that registration for the rest of the
 * run and `mock.restore()` does not undo it, so the fragment is the service the
 * next file imports (`undefined is not an object (evaluating 'service.scroll.get')`
 * was a two-key stub landing in the record list). The seam's proxy is stable and
 * only its target moves, so a fragment here never outlives the file's tests.
 */
export function offerServiceStub(module: { service: object }): void {
  offerService(module.service as AppService);
  if (!armed) {
    armed = true;
    afterAll(() => {
      restoreService();
      armed = false;
    });
  }
}
