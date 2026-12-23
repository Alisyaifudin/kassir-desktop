import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { newProductRoute } from "./New/index.tsx";
import { productDetailRoute } from "./Detail/index.tsx";
import { PhoneProductsPage } from "./phone/PhonePage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneProductsPage);

export const productRoute: RouteObject = {
  path: "products",
  children: [{ index: true, Component: PhoneAwarePage }, newProductRoute, productDetailRoute],
};
