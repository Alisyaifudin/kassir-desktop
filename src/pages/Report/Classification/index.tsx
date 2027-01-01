import { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhonePage from "./PhonePage";

const PhoneAwarePage = withPhone(Page, PhonePage);

export const reportClassificationRoute: RouteObject = {
  Component: () => (
    // The classifier rewrites how every past period reads, so it is the owner's
    // screen — the same gate `/report` has.
    <AdminOnly fallback="/records">
      <PhoneAwarePage />
    </AdminOnly>
  ),
  path: "report/classification",
};
