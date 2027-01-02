import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhonePage from "./phone";

const PhoneAwarePage = withPhone(Page, PhonePage);

function GuardedPage() {
  return (
    <RequirePermission permission="restock.manage" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  );
}

export const restockRoute: RouteObject = {
  Component: GuardedPage,
  path: "restock",
};
