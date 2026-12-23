import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { PhoneNewExtraPage } from "../phone/PhoneNewPage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneNewExtraPage);

export const newExtraRoute: RouteObject = {
  Component: () => (
    <AdminOnly fallback="/extras">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "new",
};
