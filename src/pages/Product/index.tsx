import { Outlet, type RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { newProductRoute } from "./New/index.tsx";
import { productDetailRoute } from "./Detail/index.tsx";
import { PhoneProductsPage } from "./phone/PhonePage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneProductsPage);

function ProductRoutes() {
  return (
    <RequirePermission permission="product.view" fallback="/">
      <Outlet />
    </RequirePermission>
  );
}

export const productRoute: RouteObject = {
  path: "products",
  Component: ProductRoutes,
  children: [{ index: true, Component: PhoneAwarePage }, newProductRoute, productDetailRoute],
};
