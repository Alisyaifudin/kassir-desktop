import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { PhoneCashierPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneCashierPage);

export const cashierRoute: RouteObject = {
  Component: () => (
    <AdminOnly fallback="/setting">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "cashier",
};
