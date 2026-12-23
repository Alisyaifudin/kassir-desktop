import type { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { PhoneNewComboPage } from "../phone/PhoneNewPage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneNewComboPage);

export const newComboRoute: RouteObject = {
  path: "new",
  Component: PhoneAwarePage,
};
