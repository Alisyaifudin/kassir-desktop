import { describe, expect, test } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import { Effect, Stream } from "effect";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import type { User } from "~/services/auth";
import { ALL_PERMISSION_CODES } from "~/lib/permissions";
import { offerServiceStub } from "~/integration/service-proxy";

/**
 * The permission guard that replaced the old `admin` route middleware. A user
 * without the screen's permission is sent to the fallback rather than shown an
 * empty page — and a holder of the permission must not navigate at all.
 */
let current: User = {
  id: "c1",
  name: "Ani",
  policyId: "pol_admin",
  policyName: "Admin",
  permissions: [...ALL_PERMISSION_CODES],
};

offerServiceStub({
  service: {
    auth: {
      get changes() {
        return Stream.make(current);
      },
      get: () => Effect.succeed(current),
    },
  },
});

const { RequirePermission } = await import("./RequirePermission");

let path = "";

function Probe({ fallback }: { fallback?: string }) {
  path = useLocation().pathname;
  return (
    <RequirePermission permission="user.manage" fallback={fallback}>
      <span>layar terbuka</span>
    </RequirePermission>
  );
}

function renderAt(entry = "/cashier", fallback?: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="*" element={<Probe fallback={fallback} />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RequirePermission", () => {
  test("a policy with the permission sees the screen and stays put", async () => {
    current = {
      id: "c1",
      name: "Ani",
      policyId: "pol_admin",
      policyName: "Admin",
      permissions: [...ALL_PERMISSION_CODES],
    };
    renderAt();

    expect(await screen.findByText("layar terbuka")).toBeDefined();
    expect(path).toBe("/cashier");
  });

  test("a policy without the permission is sent to the default fallback", async () => {
    current = {
      id: "c2",
      name: "Budi",
      policyId: "pol_user",
      policyName: "User",
      permissions: [],
    };
    renderAt("/cashier");

    await waitFor(() => expect(path).toBe("/setting"));
    expect(screen.queryByText("layar terbuka")).toBeNull();
  });

  test("a caller can name its own fallback", async () => {
    current = {
      id: "c2",
      name: "Budi",
      policyId: "pol_user",
      policyName: "User",
      permissions: [],
    };
    renderAt("/cashier", "/login");

    await waitFor(() => expect(path).toBe("/login"));
    expect(screen.queryByText("layar terbuka")).toBeNull();
  });
});
