import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { PhoneCategoriesPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneCategoriesPage);

export const categoryRoute: RouteObject = {
  Component: () => (
    // Filing products under categories is catalogue management, like adding a
    // product — the till only reads the result.
    <AdminOnly fallback="/products">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "categories",
};
