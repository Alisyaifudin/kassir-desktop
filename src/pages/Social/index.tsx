import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import { PhoneSocialPage } from "./phone/PhonePage";
import Page from "./page";

const PhoneAwarePage = withPhone(Page, PhoneSocialPage);

export const socialRoute: RouteObject = {
  Component: () => (
    <AdminOnly fallback="/setting">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "social",
};
