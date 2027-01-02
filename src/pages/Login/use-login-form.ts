import { useForm } from "@tanstack/react-form";
import { Effect, Either } from "effect";
import { useState } from "react";
import { useNavigate } from "~/services/route/react";
import z from "zod";
import { verify } from "~/lib/auth";
import { log } from "~/lib/log";
import { service } from "~/services";

const schema = z.object({
  id: z.string().nonempty(),
  password: z.string(),
});

type InputForm = z.infer<typeof schema>;

const defaultValues: InputForm = { id: "", password: "" };

export function useLoginForm() {
  const navigate = useNavigate();
  const [error, setError] = useState<null | string>(null);
  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: schema,
    },
    async onSubmit({ value }) {
      const { password, id } = value;
      const either = await Effect.runPromise(program(id, password));
      Either.match(either, {
        onLeft(errMsg) {
          setError(errMsg);
        },
        onRight() {
          setError(null);
          // `replace`: the login screen (or the first-run form) is not a
          // place to come back to, so it does not stay on the stack.
          navigate("/", { behavior: "replace" });
        },
      });
    },
  });
  return { error, form };
}

export function program(id: string, password: string) {
  return Effect.gen(function* () {
    let attemptedName = id;
    const outcome = yield* Effect.gen(function* () {
      const cashier = yield* service.cashier.get.byId(id);
      attemptedName = cashier.name;
      yield* verify(password, cashier.hash);
      const policy = yield* service.policy.get.byId(cashier.policyId);
      yield* service.auth.set({
        id: cashier.id,
        name: cashier.name,
        policyId: policy.id,
        policyName: policy.name,
        permissions: policy.permissions,
      });
    }).pipe(
      Effect.catchTag("CashierError", ({ message }) => {
        log.error(message);
        return Effect.fail("Gagal menyimpan di database");
      }),
      Effect.catchTag("InvokeError", ({ message }) => {
        log.error(message);
        return Effect.fail(message);
      }),
      Effect.catchTag("InvalidCredential", () => Effect.fail("Kata sandi salah")),
      Effect.catchTag("NotFound", () => Effect.fail("Akun tidak ditemukan")),
      Effect.catchTag("PolicyError", ({ message }) => {
        log.error(message);
        return Effect.fail("Gagal membaca kebijakan akun");
      }),
      Effect.catchTag("AuthError", ({ message }) => {
        log.error(message);
        return Effect.fail("Gagal menyimpan sesi");
      }),
      Effect.either,
    );
    if (outcome._tag === "Left") {
      // Best-effort: an audit failure must not change the error the form shows.
      yield* service.activity
        .record({
          action: "auth.login_failed",
          entity: "auth",
          entityId: id,
          entityLabel: attemptedName,
          outcome: "failed",
          actor: { id: null, name: attemptedName, role: null },
          detail: { reason: outcome.left },
        })
        .pipe(
          Effect.catchAll((error) =>
            Effect.sync(() => log.error(`auth: gagal mencatat login gagal: ${error.message}`)),
          ),
        );
      return yield* Effect.fail(outcome.left);
    }
    return outcome.right;
  }).pipe(Effect.either);
}
