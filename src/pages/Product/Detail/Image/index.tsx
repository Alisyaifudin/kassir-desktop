import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { PhoneImagePage } from "./phone/PhoneImagePage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneImagePage);

export const imageRoute: RouteObject = {
  Component: PhoneAwarePage,
  path: "image",
};
