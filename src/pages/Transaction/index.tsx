import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhonePage from "./phone";

export const transactionRoute: RouteObject = {
  Component: withPhone(Page, PhonePage),
  path: "transaction",
};
