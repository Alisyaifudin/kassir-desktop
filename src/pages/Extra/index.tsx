import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { newExtraRoute } from "./New/index.tsx";
import { extraDetailRoute } from "./Detail/index.tsx";
import { PhoneExtrasPage } from "./phone/PhonePage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneExtrasPage);

export const extraRoute: RouteObject = {
  path: "extras",
  children: [{ index: true, Component: PhoneAwarePage }, newExtraRoute, extraDetailRoute],
};
