import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer, Stream } from "effect";
import { ALL_PERMISSION_CODES, USER_POLICY_DEFAULT_PERMISSIONS, USER_POLICY_ID } from "~/lib/permissions";
import { ActivityLive } from "../activity/live";
import { makeTestDatabase } from "../db/test-support";
import { makeTestStore } from "../store/test-support";
import { PolicyService } from ".";
import { PolicyLive } from "./live";

function setup() {
  const { db, layer: dbLayer } = makeTestDatabase();
  const hidden = Layer.mergeAll(dbLayer, makeTestStore().layer);
  const activityLayer = ActivityLive.pipe(Layer.provide(hidden));
  return {
    db,
    layer: PolicyLive.pipe(Layer.provide(Layer.mergeAll(hidden, activityLayer))),
  };
}

function run<A>(
  layer: Layer.Layer<PolicyService>,
  program: (policy: Context.Tag.Service<typeof PolicyService>) => Effect.Effect<A, unknown>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const policy = yield* PolicyService;
      return yield* program(policy);
    }).pipe(Effect.provide(layer)),
  );
}

describe("PolicyService", () => {
  test("seeds the Admin policy with every code and the User policy with its starter set", async () => {
    const { layer } = setup();
    const policies = await run(layer, (policy) => policy.get.all());

    const admin = policies.find((item) => item.id === "pol_admin");
    const user = policies.find((item) => item.id === USER_POLICY_ID);
    expect(admin?.system).toBe(true);
    expect(admin?.permissions).toEqual([...ALL_PERMISSION_CODES]);
    expect(user?.permissions).toEqual([...USER_POLICY_DEFAULT_PERMISSIONS]);
    expect(user?.system).toBe(true);
  });

  test("adding a policy grants declared dependencies and rejects unknown codes", async () => {
    const { layer } = setup();
    const result = await run(layer, (policy) =>
      Effect.gen(function* () {
        const id = yield* policy.add({
          name: "Kasir pagi",
          description: "Hanya transaksi",
          permissions: ["product.edit"],
        });
        const created = yield* policy.get.byId(id);
        const unknown = yield* Effect.either(
          policy.add({ name: "Rusak", description: "", permissions: ["nope.code"] }),
        );
        const superAdmin = yield* Effect.either(
          policy.add({ name: "Naik", description: "", permissions: ["policy.manage"] }),
        );
        return { created, unknown, superAdmin };
      }),
    );

    expect(result.created.permissions).toEqual(["product.edit", "product.view"]);
    expect(result.unknown._tag).toBe("Left");
    expect(result.superAdmin._tag).toBe("Left");
  });

  test("system policies are read-only; custom policies update and duplicate", async () => {
    const { layer } = setup();
    const result = await run(layer, (policy) =>
      Effect.gen(function* () {
        const before = yield* policy.get.byId("pol_user");
        const updated = yield* Effect.gen(function* () {
          yield* policy.set.info("pol_user", {
            name: "User",
            description: "",
            permissions: [],
          });
          return "ok" as const;
        }).pipe(Effect.either);
        const id = yield* policy.add({
          name: "Gudang",
          description: "Stok",
          permissions: ["product.view", "product.stock.adjust"],
        });
        yield* policy.set.info(id, {
          name: "Gudang baru",
          description: "Stok dan harga",
          permissions: ["product.edit"],
        });
        const copyId = yield* policy.duplicate(id);
        const copy = yield* policy.get.byId(copyId);
        return { before, updated, copy };
      }),
    );

    expect(result.before.system).toBe(true);
    expect(result.updated._tag).toBe("Left");
    expect(result.copy.name).toBe("Gudang baru (salinan)");
    expect(result.copy.system).toBe(false);
    expect(result.copy.permissions).toEqual(["product.edit", "product.view"]);
  });

  test("a policy with holders cannot be deleted; an unused one soft-deletes", async () => {
    const { db, layer } = setup();
    const result = await run(layer, (policy) =>
      Effect.gen(function* () {
        const id = yield* policy.add({
          name: "Sementara",
          description: "",
          permissions: ["record.view"],
        });
        db.query(
          `INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash)
           VALUES ('c1', 'Ani', ?, 'h')`,
        ).run(id);
        yield* policy.get.refresh();
        const blocked = yield* Effect.either(policy.delete.byId(id));
        db.query("DELETE FROM cashiers WHERE cashier_id = 'c1'").run();
        yield* policy.get.refresh();
        const deleted = yield* Effect.either(policy.delete.byId(id));
        const remaining = yield* policy.get.all();
        return { id, blocked, deleted, remaining };
      }),
    );

    expect(result.blocked._tag).toBe("Left");
    if (result.blocked._tag === "Left") {
      expect(result.blocked.left.message).toContain("masih dipakai 1 pengguna");
    }
    expect(result.deleted._tag).toBe("Right");
    expect(result.remaining.some((item) => item.id === result.id)).toBe(false);
  });

  test("updating a policy copies its new codes onto holder accounts but not custom ones", async () => {
    const { db, layer } = setup();
    const id = await run(layer, (policy) =>
      policy.add({
        name: "Kasir",
        description: "",
        permissions: ["record.view"],
      }),
    );
    db.query(
      `INSERT INTO cashiers (cashier_id, cashier_name, cashier_policy_id, cashier_hash)
       VALUES ('c-held', 'Ani', ?, 'h1'), ('c-custom', 'Budi', NULL, 'h2')`,
    ).run(id);
    db.query(
      "INSERT INTO cashier_permissions (cashier_id, permission_code) VALUES ('c-held', 'record.view'), ('c-custom', 'record.view')",
    ).run();

    await run(layer, (policy) =>
      policy.set.info(id, {
        name: "Kasir",
        description: "",
        permissions: ["product.view"],
      }),
    );

    const held = db
      .query("SELECT permission_code FROM cashier_permissions WHERE cashier_id = 'c-held' ORDER BY permission_code")
      .all() as { permission_code: string }[];
    const custom = db
      .query("SELECT permission_code FROM cashier_permissions WHERE cashier_id = 'c-custom' ORDER BY permission_code")
      .all() as { permission_code: string }[];
    expect(held.map((row) => row.permission_code)).toEqual(["product.view"]);
    expect(custom.map((row) => row.permission_code)).toEqual(["record.view"]);
  });

  test("`changes` hydrates the seeded policies on first subscribe", async () => {
    const { layer } = setup();
    const head = await run(layer, (policy) => Stream.runHead(policy.get.changes));

    expect(head._tag).toBe("Some");
    if (head._tag === "Some") expect(head.value.length).toBe(2);
  });
});
