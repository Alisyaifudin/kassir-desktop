import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { PhoneMethodPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneMethodPage);

export const methodRoute: RouteObject = {
  Component: () => (
    <AdminOnly fallback="/setting">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "method",
};
