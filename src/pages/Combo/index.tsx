import { Outlet, type RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { comboDetailRoute } from "./Detail/index";
import { newComboRoute } from "./New/index";
import { PhoneCombosPage } from "./phone/PhonePage";
import Page from "./page";

function ComboAdminRoutes() {
  return (
    <AdminOnly fallback="/products">
      <Outlet />
    </AdminOnly>
  );
}

const PhoneAwarePage = withPhone(Page, PhoneCombosPage);

export const comboRoute: RouteObject = {
  path: "combos",
  Component: ComboAdminRoutes,
  children: [{ index: true, Component: PhoneAwarePage }, newComboRoute, comboDetailRoute],
};
