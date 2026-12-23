import type { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { PhoneEditComboPage } from "../phone/PhoneDetailPage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneEditComboPage);

export const comboDetailRoute: RouteObject = {
  path: ":id",
  Component: PhoneAwarePage,
};
