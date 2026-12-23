import { RouteObject } from "react-router";
import { searchRoute } from "./Search";
import { itemRoute } from "./Item";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneRecordListPage } from "./phone/RecordListPage";

export const recordRoute: RouteObject = {
  path: "records",
  children: [{ Component: withPhone(Page, PhoneRecordListPage), index: true }, searchRoute, itemRoute],
};
