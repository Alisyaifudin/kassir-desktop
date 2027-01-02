import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneSocialPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneSocialPage);

export const socialRoute: RouteObject = {
  Component: () => (
    <RequirePermission permission="social.manage" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  ),
  path: "social",
};
