import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer } from "effect";
import type { ActivityInput } from "../activity";
import { DatabaseService } from "../db";
import { makeTestDatabase } from "../db/test-support";
import {
  blobAudit,
  childrenDiff,
  entityAudit,
  rowDiff,
  type SyncAuditRecorder,
} from "./audit";
import { mergePage, type MergeExecutor } from "./merge";
import { GROUPS, TABLES, type WireRow } from "./schema";

function customerWire(id: string, name: string, updatedAt: number): WireRow {
  return {
    customer_id: id,
    customer_name: name,
    customer_phone: "",
    customer_updated_at: updatedAt,
    customer_deleted_at: null,
  };
}

function setup() {
  const { db, layer } = makeTestDatabase();
  const dbService = Context.get(Effect.runSync(Effect.scoped(Layer.build(layer))), DatabaseService);
  const execute: MergeExecutor = (statements) =>
    Effect.sync(() => {
      for (const statement of statements) {
        db.query(statement.sql).run(...(statement.bindings ?? []));
      }
    });
  const events: ActivityInput[] = [];
  const audit: SyncAuditRecorder = (inputs) =>
    Effect.sync(() => {
      events.push(...inputs);
      return [];
    });
  return { db, dbService, execute, events, audit };
}

describe("rowDiff", () => {
  test("keeps only columns whose value moved, null-normalised", () => {
    const def = TABLES["customer"]!;
    expect(
      rowDiff(
        def.columns,
        customerWire("c1", "Ani", 10),
        customerWire("c1", "Budi", 11),
      ),
    ).toEqual({
      customer_name: { from: "Ani", to: "Budi" },
      customer_updated_at: { from: 10, to: 11 },
    });
    expect(rowDiff(def.columns, undefined, customerWire("c1", "Ani", 10))).toMatchObject({
      customer_id: { from: null, to: "c1" },
      customer_name: { from: null, to: "Ani" },
    });
    expect(rowDiff(def.columns, customerWire("c1", "Ani", 10), undefined)).toMatchObject({
      customer_id: { from: "c1", to: null },
      customer_name: { from: "Ani", to: null },
    });
  });
});

describe("childrenDiff", () => {
  test("names added, removed and edited child ids per set", () => {
    const child = GROUPS["record"].children!.find((entry) => entry.key === "record_methods")!;
    const before = [
      { record_method_id: "m1", method_id: "cash", record_method_pay: 1000 },
      { record_method_id: "m2", method_id: "qris", record_method_pay: 2000 },
    ];
    const after = [
      { record_method_id: "m1", method_id: "cash", record_method_pay: 1500 },
      { record_method_id: "m3", method_id: "debit", record_method_pay: 3000 },
    ];

    expect(childrenDiff([child], { record_methods: before }, { record_methods: after })).toEqual({
      record_methods: { added: ["m3"], removed: ["m2"], changed: ["m1"] },
    });
    expect(childrenDiff([child], { record_methods: before }, { record_methods: before })).toEqual(
      {},
    );
  });
});

describe("audit payloads", () => {
  test("a server entity change is source sync with no actor and a stable action", () => {
    const input = entityAudit({
      group: "customer",
      entity: "customer",
      entityId: "c1",
      entityLabel: "Ani",
      operation: "update",
      seq: 9,
      changes: { customer_name: { from: "Ani", to: "Budi" } },
    });
    expect(input).toMatchObject({
      action: "sync.entity_change",
      entity: "customer",
      entityId: "c1",
      entityLabel: "Ani",
      source: "sync",
      actor: null,
      detail: {
        group: "customer",
        operation: "update",
        seq: 9,
        changes: { customer_name: { from: "Ani", to: "Budi" } },
      },
    });
  });

  test("a server blob change names its kind, digest and outcome", () => {
    expect(
      blobAudit({
        kind: "combo_cover",
        id: "cb1",
        name: "cb1.png",
        version: 1000,
        sha256: "abc",
        byteSize: 128,
        outcome: "downloaded",
      }),
    ).toMatchObject({
      action: "sync.blob_change",
      entity: "combo",
      entityId: "cb1",
      entityLabel: "cb1.png",
      source: "sync",
      actor: null,
      detail: {
        kind: "combo_cover",
        version: 1000,
        sha256: "abc",
        bytes: 128,
        outcome: "downloaded",
      },
    });
  });
});

describe("mergePage audit", () => {
  test("logs applied inserts and updates, but not noop merges", async () => {
    const h = setup();
    const merge = (
      changes: { seq: number; entity: string; row: WireRow }[],
    ) =>
      Effect.runPromise(
        mergePage({ db: h.dbService, execute: h.execute, audit: h.audit }, "customer", {
          changes,
          aggregates: [],
          deletions: [],
        }),
      );

    await merge([{ seq: 5, entity: "customer", row: customerWire("c1", "Ani", 10) }]);
    expect(h.events).toHaveLength(1);
    expect(h.events[0]).toMatchObject({
      action: "sync.entity_change",
      entity: "customer",
      entityId: "c1",
      entityLabel: "Ani",
      source: "sync",
      actor: null,
      detail: { operation: "insert", seq: 5 },
    });

    // Same row again: the merge only advances the sync marker, so it is not a
    // change the operator should see.
    await merge([{ seq: 6, entity: "customer", row: customerWire("c1", "Ani", 10) }]);
    expect(h.events).toHaveLength(1);

    await merge([{ seq: 7, entity: "customer", row: customerWire("c1", "Budi", 11) }]);
    expect(h.events).toHaveLength(2);
    expect(h.events[1]).toMatchObject({
      entityId: "c1",
      entityLabel: "Budi",
      detail: {
        operation: "update",
        seq: 7,
        changes: {
          customer_name: { from: "Ani", to: "Budi" },
          customer_updated_at: { from: 10, to: 11 },
        },
      },
    });
  });

  test("logs a deletion with what was removed", async () => {
    const h = setup();
    const merge = (
      changes: { seq: number; entity: string; row: WireRow }[],
      deletions: { seq: number; entity: string; id: string }[] = [],
    ) =>
      Effect.runPromise(
        mergePage({ db: h.dbService, execute: h.execute, audit: h.audit }, "customer", {
          changes,
          aggregates: [],
          deletions,
        }),
      );

    await merge([{ seq: 5, entity: "customer", row: customerWire("c1", "Ani", 10) }]);
    h.events.length = 0;

    await merge([], [{ seq: 9, entity: "customer", id: "c1" }]);
    expect(h.events).toHaveLength(1);
    expect(h.events[0]).toMatchObject({
      entity: "customer",
      entityId: "c1",
      entityLabel: "Ani",
      detail: {
        operation: "delete",
        seq: 9,
        changes: {
          customer_id: { from: "c1", to: null },
          customer_name: { from: "Ani", to: null },
        },
      },
    });
  });
});
