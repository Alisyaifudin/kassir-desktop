import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneMethodPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneMethodPage);

export const methodRoute: RouteObject = {
  Component: () => (
    <RequirePermission permission="method.manage" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "method",
};
