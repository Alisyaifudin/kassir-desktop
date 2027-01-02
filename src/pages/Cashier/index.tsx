import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneCashierPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneCashierPage);

export const cashierRoute: RouteObject = {
  Component: () => (
    <RequirePermission permission="user.manage" fallback="/setting">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "cashier",
};
