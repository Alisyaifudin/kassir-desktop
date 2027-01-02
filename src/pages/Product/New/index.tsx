import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import { PhoneNewProductPage } from "../phone/PhoneNewPage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneNewProductPage);

function GuardedPage() {
  return (
    <RequirePermission permission="product.create" fallback="/products">
      <PhoneAwarePage />
    </RequirePermission>
  );
}

export const newProductRoute: RouteObject = {
  Component: GuardedPage,
  path: "new",
};
