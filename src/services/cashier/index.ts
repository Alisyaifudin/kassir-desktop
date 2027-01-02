import { Effect, Context, Data, Stream } from "effect";
import { NotFound } from "~/lib/effect-error";

export class CashierError extends Data.TaggedError("CashierError")<{ message: string }> {}

export type Cashier = {
  id: string;
  /** Saved policy preset id, or `custom` when permissions were edited manually. */
  policyId: string;
  policyName: string;
  /** Effective permission codes of this account. */
  permissions: string[];
  name: string;
};

export type CashierFull = {
  hash: string;
} & Cashier;

export class CashierService extends Context.Tag("CashierService")<
  CashierService,
  {
    get: {
      all: () => Effect.Effect<Cashier[], CashierError>;
      byId: (id: string) => Effect.Effect<CashierFull, CashierError | NotFound>;
      /** Re-reads accounts + account permissions after policy-holder updates. */
      refresh: () => Effect.Effect<void, CashierError>;
      changes: Stream.Stream<Cashier[], CashierError>;
    };
    set: {
      name: (id: string, name: string) => Effect.Effect<void, CashierError>;
      password: (id: string, password: string) => Effect.Effect<void, CashierError>;
      /** Assign a saved preset (copies its permissions) or `custom` (keeps them). */
      policy: (id: string, policyId: string) => Effect.Effect<void, CashierError>;
      /** Manually edit the account permissions; matching a preset restores it. */
      permissions: (id: string, permissions: string[]) => Effect.Effect<void, CashierError>;
    };
    delete: (id: string) => Effect.Effect<void, CashierError>;
    add: (cashier: CashierFull) => Effect.Effect<void, CashierError>;
  }
>() {}
