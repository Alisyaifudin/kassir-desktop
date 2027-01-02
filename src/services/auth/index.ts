import { Effect, Context, Data, Stream } from "effect";

export class AuthError extends Data.TaggedError("AuthError")<{ message: string }> {}

export type User = {
  id: string;
  name: string;
  policyId: string;
  policyName: string;
  /** Effective permission codes from the assigned policy (Admin = every code). */
  permissions: string[];
};

export class AuthService extends Context.Tag("AuthService")<
  AuthService,
  {
    get: () => Effect.Effect<User | null, AuthError>;
    set: (user: User | null) => Effect.Effect<void, AuthError>;
    changes: Stream.Stream<User | null, AuthError>;
  }
>() {}
