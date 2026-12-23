import { RouteObject } from "react-router";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneRecordSearchPage } from "../phone/RecordSearchPage";

export const searchRoute: RouteObject = {
  path: "search",
  Component: withPhone(Page, PhoneRecordSearchPage),
};
