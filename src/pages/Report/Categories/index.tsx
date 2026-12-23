import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhonePage from "./PhonePage";

const PhoneAwarePage = withPhone(Page, PhonePage);

export const reportCategoriesRoute: RouteObject = {
  Component: () => (
    // Reached from the report screen, and behind the same gate: naming the money
    // is the owner's job, and a cashier has no report to open it from.
    <AdminOnly fallback="/records">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "report/categories",
};
