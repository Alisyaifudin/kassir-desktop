import { Outlet, RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { moneyHistoryRoute } from "./History";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneMoneyPage } from "./phone/MoneyPage";

function MoneyRoutes() {
  return (
    <RequirePermission permission="money.view" fallback="/">
      <Outlet />
    </RequirePermission>
  );
}

export const moneyRoute: RouteObject = {
  path: "money",
  Component: MoneyRoutes,
  children: [{ index: true, Component: withPhone(Page, PhoneMoneyPage) }, moneyHistoryRoute],
};
