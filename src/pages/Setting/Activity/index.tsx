import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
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
    <RequirePermission permission="audit.view">
      <Page />
    </RequirePermission>
  );
}

function PhoneActivityRoute() {
  return (
    <RequirePermission permission="audit.view">
      <PhoneActivityPage />
    </RequirePermission>
  );
}

export const activityRoute: RouteObject = {
  Component: withPhone(DesktopActivityPage, PhoneActivityRoute),
  path: "activity",
};
