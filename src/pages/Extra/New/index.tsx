import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneNewExtraPage } from "../phone/PhoneNewPage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneNewExtraPage);

export const newExtraRoute: RouteObject = {
  Component: () => (
    <RequirePermission permission="extra.manage" fallback="/extras">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "new",
};
