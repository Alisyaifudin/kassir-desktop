import { lazy } from "react";
import { RouteObject } from "react-router";
import PhoneHomePage from "./phone/PhoneHomePage";
import { withPhone } from "~/phone/with-phone";

const Page = lazy(() => import("./page"));

export const homeRoute: RouteObject = {
  index: true,
  Component: withPhone(Page, PhoneHomePage),
};
