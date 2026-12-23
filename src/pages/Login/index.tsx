import { RouteObject } from "react-router";
import Page from "./page";
import PhoneLoginPage from "./phone/PhoneLoginPage";
import { withPhone } from "~/phone/with-phone";

export const loginRoute: RouteObject = {
  Component: withPhone(Page, PhoneLoginPage),
  path: "login",
};
