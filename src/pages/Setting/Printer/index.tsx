import type { RouteObject } from "react-router";
import { AdminOnly } from "~/components/AdminOnly";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhonePrinterPage } from "../phone/PrinterPage";

/**
 * Eager on purpose: the page's head, panel titles and field labels are static
 * (`util-nav.ts` and the form markup), and its values load through `page-data`
 * inside the screen. A lazy screen under `Suspense` only hid that static half
 * behind a page-shaped skeleton, so the route imports it directly.
 */
function DesktopPrinterPage() {
  return (
    <AdminOnly>
      <Page />
    </AdminOnly>
  );
}

function PhonePrinterRoute() {
  return (
    <AdminOnly>
      <PhonePrinterPage />
    </AdminOnly>
  );
}

export const printerRoute: RouteObject = {
  Component: withPhone(DesktopPrinterPage, PhonePrinterRoute),
  path: "printer",
};
