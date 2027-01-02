import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneDebtPage } from "./phone/DebtPage";

const PhoneAwarePage = withPhone(Page, PhoneDebtPage);

function GuardedPage() {
  return (
    <RequirePermission permission="debt.view" fallback="/">
      <PhoneAwarePage />
    </RequirePermission>
  );
}

export const debtRoute: RouteObject = {
  Component: GuardedPage,
  path: "debt",
};
