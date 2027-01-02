import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer, Stream } from "effect";
import { ALL_PERMISSION_CODES, normalizeAccountGrants } from "~/lib/permissions";
import { ActivityLive } from "../activity/live";
import { CashierLive } from "../cashier/live";
import { makeTestDatabase } from "../db/test-support";
import { makeTestLocalStorage } from "../local-storage/test-support";
import { PolicyLive } from "../policy/live";
import { makeTestStore } from "../store/test-support";
import { AuthService, type User } from ".";
import { AuthLive } from "./live";

type Cashier = {
  id: string;
  name: string;
  policyId: string | null;
  hash: string;
  permissions?: string[];
};

function setup(seed: { cashiers?: Cashier[]; storage?: Record<string, unknown> } = {}) {
  const { db, layer: dbLayer } = makeTestDatabase();
  for (const cashier of seed.cashiers ?? []) {
    db.query(
      `INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash)
       VALUES (?, ?, ?, ?)`,
    ).run(cashier.id, cashier.name, cashier.policyId, cashier.hash);
    for (const code of cashier.permissions ?? []) {
      db.query(
        "INSERT INTO cashier_permissions (cashier_id, permission_code) VALUES (?, ?)",
      ).run(cashier.id, code);
    }
  }

  const storage = makeTestLocalStorage(seed.storage);
  const hidden = Layer.mergeAll(dbLayer, makeTestStore().layer);
  const activityLayer = ActivityLive.pipe(Layer.provide(hidden));
  const base = Layer.mergeAll(hidden, activityLayer, storage.layer);
  const policyLayer = PolicyLive.pipe(Layer.provide(base));
  const cashierLayer = CashierLive.pipe(Layer.provide(base), Layer.provide(policyLayer));
  return {
    db,
    entries: storage.entries,
    state: storage.state,
    layer: AuthLive.pipe(Layer.provide(base), Layer.provide(cashierLayer)),
  };
}

function run<A>(
  layer: Layer.Layer<AuthService>,
  program: (auth: Context.Tag.Service<typeof AuthService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const auth = yield* AuthService;
      return yield* program(auth);
    }).pipe(Effect.provide(layer)),
  );
}

const ANI: User = {
  id: "c1",
  name: "Ani",
  policyId: "pol_admin",
  policyName: "Admin",
  permissions: normalizeAccountGrants(ALL_PERMISSION_CODES),
};

const ADMIN_CASHIER: Cashier = {
  id: "c1",
  name: "Ani",
  policyId: "pol_admin",
  hash: "h1",
  permissions: normalizeAccountGrants(ALL_PERMISSION_CODES),
};

describe("AuthService", () => {
  test("a stored session whose cashier still exists is restored", async () => {
    const { layer } = setup({
      cashiers: [ADMIN_CASHIER],
      storage: { user: ANI },
    });

    expect(await run(layer, (auth) => auth.get())).toEqual(ANI);
  });

  test("a legacy stored session with only an id upgrades from the database", async () => {
    const { layer } = setup({
      cashiers: [ADMIN_CASHIER],
      storage: { user: { id: "c1", name: "Ani", role: "admin" } },
    });

    expect(await run(layer, (auth) => auth.get())).toEqual(ANI);
  });

  test("a session pointing at a removed cashier is signed out and erased", async () => {
    const { entries, layer } = setup({ storage: { user: ANI } });

    expect(await run(layer, (auth) => auth.get())).toBeNull();
    expect(entries.has("user")).toBe(false);
  });

  test("a malformed session is signed out rather than crashing the app", async () => {
    for (const stored of [{ id: "" }, { name: "Ani" }, "Ani", null]) {
      const { layer } = setup({
        cashiers: [ADMIN_CASHIER],
        storage: { user: stored },
      });
      expect(await run(layer, (auth) => auth.get())).toBeNull();
    }
  });

  test("signing in persists the user; signing out removes the entry", async () => {
    const { entries, layer } = setup({ cashiers: [ADMIN_CASHIER] });

    await run(layer, (auth) => auth.set(ANI));
    expect(entries.get("user")).toEqual(ANI);
    expect(await run(layer, (auth) => auth.get())).toEqual(ANI);

    await run(layer, (auth) => auth.set(null));
    expect(entries.has("user")).toBe(false);
    expect(await run(layer, (auth) => auth.get())).toBeNull();
  });

  test("a storage that cannot be read is treated as signed out", async () => {
    const { state, layer } = setup({
      cashiers: [ADMIN_CASHIER],
      storage: { user: ANI },
    });
    state.failure = "local storage penuh";

    expect(await run(layer, (auth) => auth.get())).toBeNull();
  });

  test("a restored session on hydrate does not emit auth.login", async () => {
    const { db, layer } = setup({
      cashiers: [ADMIN_CASHIER],
      storage: { user: ANI },
    });

    expect(await run(layer, (auth) => auth.get())).toEqual(ANI);
    const rows = db.query("SELECT action FROM activity").all() as { action: string }[];
    expect(rows).toEqual([]);
  });

  test("signing in emits auth.login and signing out emits auth.logout with the old actor", async () => {
    const { db, layer } = setup({ cashiers: [ADMIN_CASHIER] });

    await run(layer, (auth) => auth.set(ANI));
    await run(layer, (auth) => auth.set(ANI));
    await run(layer, (auth) => auth.set(null));

    const rows = db
      .query(
        "SELECT action, actor_id, actor_name, actor_role, outcome, detail FROM activity ORDER BY rowid ASC",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows.map((row) => row.action)).toEqual(["auth.login", "auth.logout"]);
    expect(rows[0]).toMatchObject({
      actor_id: "c1",
      actor_name: "Ani",
      actor_role: "Admin",
      outcome: "ok",
    });
    expect(JSON.parse(String(rows[0]?.detail))).toEqual({ role: "Admin" });
    expect(rows[1]).toMatchObject({
      actor_id: "c1",
      actor_name: "Ani",
      actor_role: "Admin",
      outcome: "ok",
    });
    expect(JSON.parse(String(rows[1]?.detail))).toEqual({ role: "Admin" });
  });

  test("an account with custom permissions restores them from cashier_permissions", async () => {
    const { layer } = setup({
      cashiers: [
        {
          id: "c2",
          name: "Budi",
          policyId: null,
          hash: "h2",
          permissions: ["record.view"],
        },
      ],
      storage: { user: { id: "c2" } },
    });

    expect(await run(layer, (auth) => auth.get())).toEqual({
      id: "c2",
      name: "Budi",
      policyId: "custom",
      policyName: "Custom",
      permissions: ["record.view"],
    });
  });

  test("`changes` hydrates on first subscribe, so the router waits for the check", async () => {
    const { layer } = setup({
      cashiers: [ADMIN_CASHIER],
      storage: { user: ANI },
    });

    const head = await run(layer, (auth) => Stream.runHead(auth.changes));

    expect(head._tag).toBe("Some");
    if (head._tag === "Some") expect(head.value).toEqual(ANI);
  });
});
