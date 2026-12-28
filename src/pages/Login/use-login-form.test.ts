import { beforeEach, describe, expect, test } from "bun:test";
import { Effect, Either } from "effect";
import { freshTill } from "~/integration/till-harness";
import { program } from "./use-login-form";

let service: Awaited<ReturnType<typeof freshTill>>["service"];

beforeEach(async () => {
  ({ service } = await freshTill());
});

describe("login failure activity", () => {
  test("a wrong password logs auth.login_failed with the attempted account name, never the password", async () => {
    const outcome = await Effect.runPromise(program("c1", "wrong-password"));
    expect(Either.isLeft(outcome)).toBe(true);

    const page = await Effect.runPromise(
      service.activity.query({ actions: ["auth.login_failed"] }),
    );
    expect(page.rows).toHaveLength(1);
    const row = page.rows[0]!;
    expect(row).toMatchObject({
      actorId: null,
      actorName: "Raisya",
      actorRole: null,
      outcome: "failed",
      action: "auth.login_failed",
    });
    expect(JSON.stringify(row.detail)).not.toContain("wrong-password");
    expect(row.detail).toMatchObject({ reason: expect.any(String) });
  });

  test("an unknown account logs auth.login_failed with the attempted id", async () => {
    const outcome = await Effect.runPromise(program("ghost-account", "wrong-password"));
    expect(Either.isLeft(outcome)).toBe(true);

    const page = await Effect.runPromise(
      service.activity.query({ actions: ["auth.login_failed"] }),
    );
    expect(page.rows).toHaveLength(1);
    expect(page.rows[0]?.actorName).toBe("ghost-account");
    expect(page.rows[0]?.detail).toMatchObject({ reason: "Akun tidak ditemukan" });
  });
});
