import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhonePage from "./PhonePage";

const PhoneAwarePage = withPhone(Page, PhonePage);

export const reportRoute: RouteObject = {
  Component: () => (
    // The report exposes margins and rewrites how every past period reads, so it
    // is the owner's screen — as `/customers` and `/categories` are. A cashier
    // keeps `/records`.
    <RequirePermission permission="report.view" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "report",
};
