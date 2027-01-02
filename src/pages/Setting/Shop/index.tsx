import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneShopPage } from "../phone/ShopPage";

/**
 * Eager on purpose: the page's head, panel titles and field labels are static
 * (`util-nav.ts` and the form markup), and its values load through `page-data`
 * inside the screen. A lazy screen under `Suspense` only hid that static half
 * behind a page-shaped skeleton, so the route imports it directly.
 */
function DesktopShopPage() {
  return (
    <RequirePermission permission="shop.profile.edit">
      <Page />
    </RequirePermission>
  );
}

function PhoneShopRoute() {
  return (
    <RequirePermission permission="shop.profile.edit">
      <PhoneShopPage />
    </RequirePermission>
  );
}

export const shopRoute: RouteObject = {
  Component: withPhone(DesktopShopPage, PhoneShopRoute),
  path: "shop",
};
