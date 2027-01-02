import type { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneSyncPage } from "../phone/SyncPage";

/**
 * Admin-only, like Data and Printer: the token is the shop's whole sync
 * credential, and a cashier has no reason to read or change it.
 *
 * Eager, like the other settings screens — the copy is static and the stored
 * configuration loads through `useQuery` inside the panel.
 */
function DesktopSyncPage() {
  return (
    <RequirePermission permission="device.manage">
      <Page />
    </RequirePermission>
  );
}

function PhoneSyncRoute() {
  return (
    <RequirePermission permission="device.manage">
      <PhoneSyncPage />
    </RequirePermission>
  );
}

export const syncRoute: RouteObject = {
  Component: withPhone(DesktopSyncPage, PhoneSyncRoute),
  path: "sync",
};
