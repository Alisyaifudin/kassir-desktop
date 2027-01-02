import { Outlet, RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { newExtraRoute } from "./New/index.tsx";
import { extraDetailRoute } from "./Detail/index.tsx";
import { PhoneExtrasPage } from "./phone/PhonePage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneExtrasPage);

function ExtraRoutes() {
  return (
    <RequirePermission permission="extra.view" fallback="/">
      <Outlet />
    </RequirePermission>
  );
}

export const extraRoute: RouteObject = {
  path: "extras",
  Component: ExtraRoutes,
  children: [{ index: true, Component: PhoneAwarePage }, newExtraRoute, extraDetailRoute],
};
