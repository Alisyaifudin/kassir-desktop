import { describe, expect, test } from "bun:test";
import { Context, Effect, Stream } from "effect";
import { ActivityService } from ".";
import { makeTestActivity } from "./test-support";

function setup(seed: Record<string, unknown> = {}) {
  const activity = makeTestActivity(seed);
  const program = <A>(
    run: (service: Context.Tag.Service<typeof ActivityService>) => Effect.Effect<A, unknown>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const service = yield* ActivityService;
        return yield* run(service);
      }).pipe(Effect.provide(activity.layer)),
    );
  return { ...activity, program };
}

const BUDI = { id: "c-budi", name: "Budi", role: "admin" };
const SARI = { id: "c-sari", name: "Sari", role: "user" };

describe("activity service", () => {
  test("tx writes the domain statement and the event atomically with the session actor", async () => {
    const { db, program } = setup();
    await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        yield* activity.tx(
          [
            {
              sql: "INSERT INTO categories (category_id, category_name, category_updated_at) VALUES ($1,$2,$3)",
              bindings: ["cat-1", "Minuman", 1],
            },
          ],
          {
            action: "category.create",
            entity: "category",
            entityId: "cat-1",
            entityLabel: "Minuman",
            detail: { name: "Minuman" },
          },
        );
      }),
    );

    const cats = db.db.query("SELECT category_id FROM categories").all() as {
      category_id: string;
    }[];
    expect(cats.map((row) => row.category_id)).toEqual(["cat-1"]);
    const rows = db.db
      .query(
        "SELECT action, actor_id, actor_name, actor_role, entity, entity_id, entity_label, outcome, source, detail FROM activity",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "category.create",
      actor_id: "c-budi",
      actor_name: "Budi",
      actor_role: "admin",
      entity: "category",
      entity_id: "cat-1",
      entity_label: "Minuman",
      outcome: "ok",
      source: "ui",
    });
    expect(JSON.parse(String(rows[0]?.detail))).toEqual({ name: "Minuman" });
  });

  test("a failing transaction rolls back the event too", async () => {
    const { db, program } = setup();
    await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        yield* activity.record({ action: "auth.login", detail: { role: "admin" } });
        const result = yield* Effect.either(
          activity.tx(
            [{ sql: "INSERT INTO does_not_exist (x) VALUES ($1)", bindings: ["x"] }],
            { action: "category.create", entity: "category", entityId: "x" },
          ),
        );
        expect(result._tag).toBe("Left");
      }),
    );
    const rows = db.db.query("SELECT action FROM activity").all() as { action: string }[];
    expect(rows.map((row) => row.action)).toEqual(["auth.login"]);
  });

  test("record takes the session actor, and an explicit actor override wins", async () => {
    const { program } = setup();
    const page = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(SARI);
        yield* activity.record({ action: "auth.logout", detail: { role: "user" }, at: 100 });
        yield* activity.record({
          action: "auth.login_failed",
          outcome: "failed",
          actor: { id: null, name: "Budi", role: null },
          detail: { reason: "Kata sandi salah" },
          source: "ui",
          at: 200,
        });
        yield* activity.record({
          action: "sync.run",
          actor: null,
          source: "sync",
          detail: { pulled: 1, pushed: 2, rejected: 0, durationMs: 10 },
          at: 300,
        });
        return yield* activity.query();
      }),
    );
    expect(
      page.rows.map((row) => [row.action, row.actorId, row.actorName, row.source, row.outcome]),
    ).toEqual([
      ["sync.run", null, null, "sync", "ok"],
      ["auth.login_failed", null, "Budi", "ui", "failed"],
      ["auth.logout", "c-sari", "Sari", "ui", "ok"],
    ]);
  });

  test("suppress skips event rows but still runs the statements", async () => {
    const { db, program } = setup();
    const page = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        yield* activity.suppress(
          activity.tx(
            [
              {
                sql: "INSERT INTO categories (category_id, category_name, category_updated_at) VALUES ($1,$2,$3)",
                bindings: ["cat-1", "Minuman", 1],
              },
            ],
            { action: "category.create", entity: "category", entityId: "cat-1" },
          ),
        );
        yield* activity.suppress(
          activity.record({ action: "product.create", entity: "product", entityId: "p-1" }),
        );
        return yield* activity.query();
      }),
    );
    const cats = db.db.query("SELECT category_id FROM categories").all() as {
      category_id: string;
    }[];
    expect(cats).toHaveLength(1);
    expect(page.rows).toEqual([]);
  });

  test("query filters by search, group, actor, outcome, source and range", async () => {
    const { program } = setup();
    const result = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        yield* activity.record({
          action: "category.create",
          entity: "category",
          entityId: "c1",
          entityLabel: "Minuman",
          detail: { name: "Minuman" },
        });
        yield* activity.record({
          action: "product.create",
          entity: "product",
          entityId: "p1",
          entityLabel: "Kopi Susu",
          detail: { name: "Kopi Susu" },
        });
        yield* activity.setActor(SARI);
        yield* activity.record({
          action: "record.sale",
          entity: "record",
          entityId: "r1",
          entityLabel: "TRX-1",
          detail: { total: 45000 },
        });
        yield* activity.record({
          action: "auth.login_failed",
          outcome: "failed",
          actor: null,
          detail: { reason: "Kata sandi salah" },
        });
        yield* activity.record({ action: "sync.run", source: "sync", actor: null, detail: {} });
        return {
          all: yield* activity.query(),
          search: yield* activity.query({ search: "kopi" }),
          searchDetail: yield* activity.query({ search: "45000" }),
          groups: yield* activity.query({ groups: ["record"] }),
          actors: yield* activity.query({ actors: ["c-budi"] }),
          system: yield* activity.query({ actors: [null] }),
          failed: yield* activity.query({ outcome: "failed" }),
          source: yield* activity.query({ source: "sync" }),
          range: yield* activity.query({ from: 0, to: Date.now() + 1 }),
        };
      }),
    );

    expect(result.all.total).toBe(5);
    expect(result.search.rows.map((row) => row.entityLabel)).toEqual(["Kopi Susu"]);
    expect(result.searchDetail.rows.map((row) => row.action)).toEqual(["record.sale"]);
    expect(result.groups.rows.map((row) => row.action)).toEqual(["record.sale"]);
    expect(result.actors.rows).toHaveLength(2);
    expect(result.system.rows.map((row) => row.action).sort()).toEqual([
      "auth.login_failed",
      "sync.run",
    ]);
    expect(result.failed.rows.map((row) => row.action)).toEqual(["auth.login_failed"]);
    expect(result.source.rows.map((row) => row.action)).toEqual(["sync.run"]);
    expect(result.range.total).toBe(5);
  });

  test("paginates newest-first with a stable keyset cursor", async () => {
    const { program } = setup();
    const result = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        for (let i = 0; i < 5; i += 1) {
          yield* activity.record({
            action: "category.create",
            entity: "category",
            entityId: `c${i}`,
            entityLabel: `Cat ${i}`,
            at: 1000 + i,
          });
        }
        const first = yield* activity.query({}, { limit: 2 });
        const second = yield* activity.query({}, { limit: 2, cursor: first.next });
        const third = yield* activity.query({}, { limit: 2, cursor: second.next });
        return { first, second, third };
      }),
    );
    expect(result.first.rows.map((row) => row.entityLabel)).toEqual(["Cat 4", "Cat 3"]);
    expect(result.first.total).toBe(5);
    expect(result.first.next).not.toBeNull();
    expect(result.second.rows.map((row) => row.entityLabel)).toEqual(["Cat 2", "Cat 1"]);
    expect(result.third.rows.map((row) => row.entityLabel)).toEqual(["Cat 0"]);
    expect(result.third.next).toBeNull();
  });

  test("offset pagination serves numbered pages over the same filtered total", async () => {
    const { program } = setup();
    const result = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        for (let i = 0; i < 7; i += 1) {
          yield* activity.record({
            action: "category.create",
            entity: "category",
            entityId: `c${i}`,
            entityLabel: `Cat ${i}`,
            at: 1000 + i,
            detail: i % 2 === 0 ? { name: `Cat ${i}` } : { name: "odd" },
          });
        }
        const first = yield* activity.query({}, { limit: 3, offset: 0 });
        const second = yield* activity.query({}, { limit: 3, offset: 3 });
        const third = yield* activity.query({}, { limit: 3, offset: 6 });
        const beyond = yield* activity.query({}, { limit: 3, offset: 9 });
        const filtered = yield* activity.query({ search: "odd" }, { limit: 2, offset: 2 });
        return { first, second, third, beyond, filtered };
      }),
    );
    expect(result.first.rows.map((row) => row.entityLabel)).toEqual(["Cat 6", "Cat 5", "Cat 4"]);
    expect(result.second.rows.map((row) => row.entityLabel)).toEqual(["Cat 3", "Cat 2", "Cat 1"]);
    expect(result.third.rows.map((row) => row.entityLabel)).toEqual(["Cat 0"]);
    expect(result.third.next).toBeNull();
    expect(result.beyond.rows).toEqual([]);
    expect(result.beyond.total).toBe(7);
    expect(result.filtered.total).toBe(3);
    expect(result.filtered.rows.map((row) => row.entityLabel)).toEqual(["Cat 1"]);
    expect(result.first.total).toBe(7);
  });

  test("archiving with nothing in range is an empty result, not a dialog", async () => {
    const { program } = setup();
    const result = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        yield* activity.record({
          action: "category.create",
          entity: "category",
          entityId: "c1",
          at: 5000,
        });
        return yield* activity.archive({ throughAt: 4000 });
      }),
    );
    expect(result).toEqual({ type: "empty" });
  });

  test("changes exposes the current revision and a bump per committed write", async () => {
    const { program } = setup();
    const revisions = await program((activity) =>
      Effect.gen(function* () {
        yield* activity.setActor(BUDI);
        const before = yield* Stream.runCollect(Stream.take(activity.changes, 1));
        yield* activity.record({ action: "category.create", entity: "category", entityId: "c1" });
        yield* activity.record({ action: "category.create", entity: "category", entityId: "c2" });
        const after = yield* Stream.runCollect(Stream.take(activity.changes, 1));
        return { before: [...before], after: [...after] };
      }),
    );
    expect(revisions).toEqual({ before: [0], after: [2] });
  });
});
