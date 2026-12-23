import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { PhoneCustomerPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneCustomerPage);

export const customerRoute: RouteObject = {
  Component: () => (
    <AdminOnly fallback="/setting">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "customer",
};
