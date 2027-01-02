import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhonePage from "./phone";

const PhoneAwarePage = withPhone(Page, PhonePage);

function GuardedPage() {
  return (
    <RequirePermission permission="pos.sell" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  );
}

export const posRoute: RouteObject = {
  Component: GuardedPage,
  path: "pos",
};
