import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import Page from "./page";

export const policyRoute: RouteObject = {
  Component: () => (
    <RequirePermission permission="policy.manage">
      <Page />
    </RequirePermission>
  ),
  path: "policies",
};
