import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { PhoneNewProductPage } from "../phone/PhoneNewPage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneNewProductPage);

export const newProductRoute: RouteObject = {
  Component: PhoneAwarePage,
  path: "new",
};
