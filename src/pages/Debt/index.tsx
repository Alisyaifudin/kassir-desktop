import { RouteObject } from "react-router";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneDebtPage } from "./phone/DebtPage";

export const debtRoute: RouteObject = {
  Component: withPhone(Page, PhoneDebtPage),
  path: "debt",
};
