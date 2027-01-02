import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneDataPage } from "../phone/DataPage";

/**
 * Eager on purpose: the page's head, panel titles and field labels are static
 * (`util-nav.ts` and the form markup), and its values load through `page-data`
 * inside the screen. A lazy screen under `Suspense` only hid that static half
 * behind a page-shaped skeleton, so the route imports it directly.
 */
function DesktopDataPage() {
  return (
    <RequirePermission permission="data.manage">
      <Page />
    </RequirePermission>
  );
}

function PhoneDataRoute() {
  return (
    <RequirePermission permission="data.manage">
      <PhoneDataPage />
    </RequirePermission>
  );
}

export const dataRoute: RouteObject = {
  Component: withPhone(DesktopDataPage, PhoneDataRoute),
  path: "data",
};
