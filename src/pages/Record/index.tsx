import { Outlet, RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { searchRoute } from "./Search";
import { itemRoute } from "./Item";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneRecordListPage } from "./phone/RecordListPage";

function RecordRoutes() {
  return (
    <RequirePermission permission="record.view" fallback="/">
      <Outlet />
    </RequirePermission>
  );
}

export const recordRoute: RouteObject = {
  path: "records",
  Component: RecordRoutes,
  children: [{ Component: withPhone(Page, PhoneRecordListPage), index: true }, searchRoute, itemRoute],
};
