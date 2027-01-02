import { Effect, Either } from "effect";
import { useMutation } from "~/components/Loader";
import { hash } from "~/lib/auth";
import { CUSTOM_POLICY_ID } from "~/lib/permissions";
import { generateId } from "~/lib/random";
import { service } from "~/services";

export type NewCashierInput = {
  name: string;
  policyId: string;
  /** Present when the account uses a custom (manually chosen) permission set. */
  permissions?: string[];
};

/**
 * Creates a cashier with the empty password; they set their own password from
 * Setting → Profile. An existing policy is assigned as-is, while a custom
 * selection becomes a real policy first — permissions live on the policy, never
 * on the individual account.
 */
export function useNewCashier(onClose: () => void) {
  const { error, pending, mutate } = useMutation((input: NewCashierInput) =>
    Effect.gen(function* () {
      const isCustom = input.policyId === CUSTOM_POLICY_ID;
      const policy = isCustom
        ? { id: CUSTOM_POLICY_ID, name: "Custom", permissions: [] }
        : yield* service.policy.get.byId(input.policyId);
      const id = generateId();
      const passwordHash = yield* hash("");
      yield* service.cashier.add({
        id,
        name: input.name,
        policyId: policy.id,
        policyName: policy.name,
        permissions: isCustom ? (input.permissions ?? []) : policy.permissions,
        hash: passwordHash,
      });
    }),
  );

  async function create(input: NewCashierInput): Promise<boolean> {
    const result = await mutate(input);
    if (Either.isRight(result)) {
      onClose();
      return true;
    }
    return false;
  }

  return { create, pending, error: error?.message ?? null };
}
