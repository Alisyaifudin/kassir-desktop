import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneImagePage } from "../phone/ImagePage";

/**
 * Eager on purpose, like the rest of the section: the head, the panel titles and
 * every label are static, and only the numbers load. A lazy screen behind
 * `Suspense` would hide that static half behind a page-shaped skeleton.
 *
 * Admins only: the job rewrites the files every product's gallery draws from, and
 * it is the shop's storage — not a cashier's screen.
 */
function DesktopImagePage() {
  return (
    <RequirePermission permission="image.manage">
      <Page />
    </RequirePermission>
  );
}

function PhoneImageRoute() {
  return (
    <RequirePermission permission="image.manage">
      <PhoneImagePage />
    </RequirePermission>
  );
}

export const imageRoute: RouteObject = {
  Component: withPhone(DesktopImagePage, PhoneImageRoute),
  path: "image",
};
