import { RouteObject } from "react-router";
import { moneyHistoryRoute } from "./History";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneMoneyPage } from "./phone/MoneyPage";

export const moneyRoute: RouteObject = {
  path: "money",
  children: [{ index: true, Component: withPhone(Page, PhoneMoneyPage) }, moneyHistoryRoute],
};
