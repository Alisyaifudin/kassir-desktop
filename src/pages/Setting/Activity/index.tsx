import type { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneActivityPage } from "../phone/ActivityPage";

/**
 * Eager on purpose, like the rest of the section: the head, filter labels and
 * panel titles are static, and only the feed/archive reads load. Admins only —
 * the page exposes every user's activity and the archive action.
 */
function DesktopActivityPage() {
  return (
    <AdminOnly>
      <Page />
    </AdminOnly>
  );
}

function PhoneActivityRoute() {
  return (
    <AdminOnly>
      <PhoneActivityPage />
    </AdminOnly>
  );
}

export const activityRoute: RouteObject = {
  Component: withPhone(DesktopActivityPage, PhoneActivityRoute),
  path: "activity",
};
