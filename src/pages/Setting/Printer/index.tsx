import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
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
    <RequirePermission permission="printer.manage">
      <Page />
    </RequirePermission>
  );
}

function PhonePrinterRoute() {
  return (
    <RequirePermission permission="printer.manage">
      <PhonePrinterPage />
    </RequirePermission>
  );
}

export const printerRoute: RouteObject = {
  Component: withPhone(DesktopPrinterPage, PhonePrinterRoute),
  path: "printer",
};
