import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneCategoriesPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneCategoriesPage);

export const categoryRoute: RouteObject = {
  Component: () => (
    // Filing products under categories is catalogue management, like adding a
    // product — the till only reads the result.
    <RequirePermission permission="product.category.manage" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "categories",
};
