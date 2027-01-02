import { Outlet, type RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { comboDetailRoute } from "./Detail/index";
import { newComboRoute } from "./New/index";
import { PhoneCombosPage } from "./phone/PhonePage";
import Page from "./page";

function ComboAdminRoutes() {
  return (
    <RequirePermission permission="combo.manage" fallback="/">
      <Outlet />
    </RequirePermission>
  );
}

const PhoneAwarePage = withPhone(Page, PhoneCombosPage);

export const comboRoute: RouteObject = {
  path: "combos",
  Component: ComboAdminRoutes,
  children: [{ index: true, Component: PhoneAwarePage }, newComboRoute, comboDetailRoute],
};
