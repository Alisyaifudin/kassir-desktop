import { Context, Data, Effect, Stream } from "effect";
import type { NotFound } from "~/lib/effect-error";

export class PolicyError extends Data.TaggedError("PolicyError")<{ message: string }> {}

export type Policy = {
  id: string;
  name: string;
  description: string;
  /** Seeded templates are read-only and copyable. */
  system: boolean;
  /** Effective normalized permission codes (Admin is always every code). */
  permissions: string[];
  /** Live cashiers currently holding this policy. */
  userCount: number;
  updatedAt: number;
};

export type PolicyInput = {
  name: string;
  description: string;
  permissions: string[];
};

export class PolicyService extends Context.Tag("PolicyService")<
  PolicyService,
  {
    get: {
      all: () => Effect.Effect<Policy[], PolicyError>;
      /** Re-reads policies + holder counts after cashier assignments change. */
      refresh: () => Effect.Effect<void, PolicyError>;
      byId: (id: string) => Effect.Effect<Policy, PolicyError | NotFound>;
      changes: Stream.Stream<Policy[], PolicyError>;
    };
    add: (input: PolicyInput) => Effect.Effect<string, PolicyError>;
    set: {
      info: (id: string, input: PolicyInput) => Effect.Effect<void, PolicyError | NotFound>;
    };
    duplicate: (id: string) => Effect.Effect<string, PolicyError | NotFound>;
    delete: { byId: (id: string) => Effect.Effect<void, PolicyError | NotFound> };
  }
>() {}
