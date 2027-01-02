import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneCustomerPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneCustomerPage);

export const customerRoute: RouteObject = {
  Component: () => (
    <RequirePermission permission="customer.manage" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "customer",
};
