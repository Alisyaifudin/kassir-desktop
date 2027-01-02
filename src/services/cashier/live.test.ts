import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer, Stream } from "effect";
import { ALL_PERMISSION_CODES, CUSTOM_POLICY_ID, USER_POLICY_DEFAULT_PERMISSIONS, USER_POLICY_ID, normalizeAccountGrants } from "~/lib/permissions";
import { ActivityService } from "../activity";
import { ActivityLive } from "../activity/live";
import { makeTestDatabase } from "../db/test-support";
import { makeTestStore } from "../store/test-support";
import { PolicyLive } from "../policy/live";
import { CashierService } from ".";
import { CashierLive } from "./live";

/**
 * The cashier list backs the login picker, the day list and the receipt, and
 * `get.byId` is what the login screen reads the password hash from. Every
 * cashier points at one policy; the system policies `pol_user` and `pol_admin`
 * are seeded by migration 70.
 */
function setup() {
  const { db, layer: dbLayer } = makeTestDatabase();
  const hidden = Layer.mergeAll(dbLayer, makeTestStore().layer);
  const activityLayer = ActivityLive.pipe(Layer.provide(hidden));
  const base = Layer.mergeAll(hidden, activityLayer);
  const policyLayer = PolicyLive.pipe(Layer.provide(base));
  return {
    db,
    layer: CashierLive.pipe(Layer.provide(base), Layer.provide(policyLayer)),
    activityLayer,
  };
}

function run<A>(
  layer: Layer.Layer<CashierService>,
  program: (cashier: Context.Tag.Service<typeof CashierService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const cashier = yield* CashierService;
      return yield* program(cashier);
    }).pipe(Effect.provide(layer)),
  );
}

type Row = {
  cashier_name: string;
  cashier_policy_id: string | null;
  cashier_hash: string;
};

const findRow = (db: ReturnType<typeof setup>["db"], id: string): Row | null =>
  db
    .query<Row, [string]>(
      "SELECT cashier_name, cashier_policy_id, cashier_hash FROM cashiers WHERE cashier_id = ?",
    )
    .get(id);

const row = (db: ReturnType<typeof setup>["db"], id: string): Row => {
  const found = findRow(db, id);
  if (found === null) throw new Error(`cashiers row ${id} is missing`);
  return found;
};

const addUser = (id: string, name: string, hash = "h") => ({
  id,
  name,
  policyId: "pol_user",
  policyName: "User",
  permissions: [...USER_POLICY_DEFAULT_PERMISSIONS],
  hash,
});

const addAdmin = (id: string, name: string, hash = "h") => ({
  id,
  name,
  policyId: "pol_admin",
  policyName: "Admin",
  permissions: [],
  hash,
});

describe("CashierService", () => {
  test("the list is alphabetical and carries the policy", async () => {
    const { layer } = setup();
    const all = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Siti"));
        yield* cashier.add(addAdmin("c2", "Ani"));
        return yield* cashier.get.all();
      }),
    );

    expect(all.map((item) => item.name)).toEqual(["Ani", "Siti"]);
    expect(all[0].policyId).toBe("pol_admin");
    expect(all[0].policyName).toBe("Admin");
  });

  test("a name is stored trimmed with inner whitespace collapsed", async () => {
    const { db, layer } = setup();
    await run(layer, (cashier) => cashier.add(addUser("c1", "  Budi   Santoso  ")));

    expect(row(db, "c1").cashier_name).toBe("Budi Santoso");
    expect((await run(layer, (cashier) => cashier.get.all()))[0].name).toBe("Budi Santoso");
  });

  test("a rename is normalized and re-sorts the list", async () => {
    const { layer } = setup();
    const all = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Ani"));
        yield* cashier.add(addUser("c2", "Budi"));
        yield* cashier.set.name("c1", "  Zainab   Putri ");
        return yield* cashier.get.all();
      }),
    );

    expect(all.map((item) => item.name)).toEqual(["Budi", "Zainab Putri"]);
  });

  test("two names that normalize to the same text fail without a database string", async () => {
    const { layer } = setup();
    const result = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Budi"));
        const second = yield* Effect.either(cashier.add(addUser("c2", " Budi  ")));
        return { second, all: yield* cashier.get.all() };
      }),
    );

    expect(result.second._tag).toBe("Left");
    if (result.second._tag === "Left") {
      expect(result.second.left._tag).toBe("CashierError");
      expect(result.second.left.message).not.toContain("UNIQUE");
    }
    expect(result.all.map((item) => item.name)).toEqual(["Budi"]);
  });

  test("adding with an unknown policy fails cleanly", async () => {
    const { layer } = setup();
    const result = await run(layer, (cashier) =>
      Effect.either(
        cashier.add({
          id: "c1",
          name: "Ani",
          policyId: "pol_missing",
          policyName: "Missing",
          permissions: [],
          hash: "h1",
        }),
      ),
    );

    expect(result._tag).toBe("Left");
    if (result._tag === "Left") expect(result.left.message).toContain("Kebijakan tidak ditemukan");
  });

  test("`byId` returns the stored hash and policy for the login check", async () => {
    const { layer } = setup();
    const found = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addAdmin("c1", "Ani", "hash-1"));
        return yield* cashier.get.byId("c1");
      }),
    );

    expect(found).toEqual({
      id: "c1",
      name: "Ani",
      policyId: "pol_admin",
      policyName: "Admin",
      permissions: normalizeAccountGrants(ALL_PERMISSION_CODES),
      hash: "hash-1",
    });
  });

  test("`byId` reports a missing cashier as NotFound", async () => {
    const { layer } = setup();
    const result = await run(layer, (cashier) => Effect.either(cashier.get.byId("nope")));

    expect(result._tag).toBe("Left");
    if (result._tag === "Left") expect(result.left._tag).toBe("NotFound");
  });

  test("a password change is visible to `byId` without a reload", async () => {
    const { layer } = setup();
    const found = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addAdmin("c1", "Ani", "old"));
        yield* cashier.set.password("c1", "new");
        return yield* cashier.get.byId("c1");
      }),
    );

    expect(found.hash).toBe("new");
  });

  test("a policy change is reflected in the list", async () => {
    const { layer } = setup();
    const all = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Ani"));
        yield* cashier.set.policy("c1", "pol_admin");
        return yield* cashier.get.all();
      }),
    );

    expect(all[0].policyId).toBe("pol_admin");
    expect(all[0].policyName).toBe("Admin");
  });

  test("a custom account stores its own permissions and reports Custom", async () => {
    const { db, layer } = setup();
    const found = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add({
          id: "c1",
          name: "Ani",
          policyId: CUSTOM_POLICY_ID,
          policyName: "Custom",
          permissions: ["record.view"],
          hash: "h1",
        });
        return yield* cashier.get.byId("c1");
      }),
    );

    expect(found.policyId).toBe(CUSTOM_POLICY_ID);
    expect(found.policyName).toBe("Custom");
    expect(found.permissions).toEqual(["record.view"]);
    const codes = db
      .query("SELECT permission_code FROM cashier_permissions WHERE cashier_id = 'c1'")
      .all() as { permission_code: string }[];
    expect(codes.map((row) => row.permission_code)).toEqual(["record.view"]);
  });

  test("selecting a preset copies its permissions; editing them marks custom or matches a preset", async () => {
    const { layer } = setup();
    const result = await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Ani"));
        yield* cashier.set.policy("c1", "pol_admin");
        const admin = yield* cashier.get.byId("c1");

        yield* cashier.set.permissions("c1", ["product.edit"]);
        const custom = yield* cashier.get.byId("c1");

        yield* cashier.set.permissions("c1", [...USER_POLICY_DEFAULT_PERMISSIONS]);
        const matchedUser = yield* cashier.get.byId("c1");

        yield* cashier.set.policy("c1", CUSTOM_POLICY_ID);
        const keptCustom = yield* cashier.get.byId("c1");
        return { admin, custom, matchedUser, keptCustom };
      }),
    );

    expect(result.admin.permissions).toEqual(normalizeAccountGrants(ALL_PERMISSION_CODES));
    expect(result.custom.policyId).toBe(CUSTOM_POLICY_ID);
    expect(result.custom.policyName).toBe("Custom");
    expect(result.custom.permissions).toEqual(["product.edit", "product.view"]);
    expect(result.matchedUser.policyId).toBe(USER_POLICY_ID);
    expect(result.matchedUser.policyName).toBe("User");
    expect(result.matchedUser.permissions).toEqual([...USER_POLICY_DEFAULT_PERMISSIONS]);
    expect(result.keptCustom.policyId).toBe(CUSTOM_POLICY_ID);
    expect(result.keptCustom.permissions).toEqual([...USER_POLICY_DEFAULT_PERMISSIONS]);
  });

  test("a deleted cashier leaves the list and the table", async () => {
    const { db, layer } = setup();
    await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Ani"));
        yield* cashier.delete("c1");
      }),
    );

    expect(findRow(db, "c1")).toBeNull();
    expect(await run(layer, (cashier) => cashier.get.all())).toEqual([]);
  });

  test("a password change logs cashier.password_update without the hash", async () => {
    const { db, layer } = setup();
    await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addAdmin("c1", "Ani", "hash-secret-1"));
        yield* cashier.set.password("c1", "hash-secret-2");
      }),
    );

    const rows = db
      .query("SELECT action, entity, entity_id, entity_label, detail FROM activity WHERE action = 'cashier.password_update'")
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entity: "cashier",
      entity_id: "c1",
      entity_label: "Ani",
    });
    expect(JSON.parse(String(rows[0]?.detail))).toEqual({ self: false });
    expect(String(rows[0]?.detail)).not.toContain("hash-secret");
  });

  test("a password change by the same cashier sets self true", async () => {
    const { db, layer, activityLayer } = setup();
    await Effect.runPromise(
      Effect.gen(function* () {
        const cashier = yield* CashierService;
        const activity = yield* ActivityService;
        yield* activity.setActor({ id: "c1", name: "Ani", role: "Admin" });
        yield* cashier.add(addAdmin("c1", "Ani", "h1"));
        yield* cashier.set.password("c1", "h2");
        yield* cashier.add(addUser("c2", "Budi", "h3"));
        yield* cashier.set.password("c2", "h4");
      }).pipe(Effect.provide(Layer.mergeAll(layer, activityLayer))),
    );

    const rows = db
      .query("SELECT entity_id, detail FROM activity WHERE action = 'cashier.password_update' ORDER BY entity_id ASC")
      .all() as Array<{ entity_id: string; detail: string }>;
    expect(rows.map((row) => [row.entity_id, JSON.parse(row.detail)])).toEqual([
      ["c1", { self: true }],
      ["c2", { self: false }],
    ]);
  });

  test("create, update and delete log snapshots or diffs without the hash", async () => {
    const { db, layer } = setup();
    await run(layer, (cashier) =>
      Effect.gen(function* () {
        yield* cashier.add(addUser("c1", "Ani", "h1"));
        yield* cashier.set.name("c1", "Ani Baru");
        yield* cashier.set.policy("c1", "pol_admin");
        yield* cashier.delete("c1");
      }),
    );

    const rows = db
      .query("SELECT action, detail FROM activity ORDER BY rowid ASC")
      .all() as Array<{ action: string; detail: string }>;
    expect(rows.map((row) => row.action)).toEqual([
      "cashier.create",
      "cashier.update",
      "cashier.update",
      "cashier.delete",
    ]);
    expect(JSON.parse(rows[0]!.detail)).toEqual({ name: "Ani", policy: "User" });
    expect(JSON.parse(rows[1]!.detail)).toEqual({
      changes: { name: { from: "Ani", to: "Ani Baru" } },
    });
    expect(JSON.parse(rows[2]!.detail)).toEqual({
      changes: { policy: { from: "User", to: "Admin" } },
    });
    expect(JSON.parse(rows[3]!.detail)).toEqual({ name: "Ani Baru", policy: "Admin" });
    expect(rows.every((row) => !row.detail.includes("h1"))).toBe(true);
  });

  test("`changes` hydrates from the database before it replays", async () => {
    const { db, layer } = setup();
    db.exec(`INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash)
      VALUES ('c1', 'Ani', 'pol_admin', 'h1')`);

    const head = await run(layer, (cashier) => Stream.runHead(cashier.get.changes));

    expect(head._tag).toBe("Some");
    if (head._tag === "Some") expect(head.value.map((item) => item.name)).toEqual(["Ani"]);
  });
});
