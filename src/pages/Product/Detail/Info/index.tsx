import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { PhoneInfoPage } from "./phone/PhoneInfoPage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneInfoPage);

export const detailRoute: RouteObject = {
  Component: PhoneAwarePage,
  index: true,
};
