import type { RouteObject } from "react-router";
import { shopRoute } from "./Shop";
import { dataRoute } from "./Data";
import { imageRoute } from "./Image";
import { activityRoute } from "./Activity";
import { policyRoute } from "./Policy";
import { profileRoute } from "./Profile";
import { printerRoute } from "./Printer";
import { syncRoute } from "./Sync";
import Layout from "./layout";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneSettingLayout } from "./phone/PhoneLayout";
import { PhoneSettingHubPage } from "./phone/SettingHubPage";

/**
 * The settings section.
 *
 * The shell and the hub are imported eagerly, and that is the point: the hub is a
 * table of contents — section names, five rows, their descriptions and the version
 * — every word of which is static data (`util-nav.ts`), plus `useUser`'s name,
 * which is seeded synchronously from the service that already answered at login.
 * Code-splitting it behind a full-page skeleton meant the operator watched a grey
 * outline of a list whose content never had to be fetched.
 *
 * The screens *inside* the section stay lazy: those are forms and consoles whose
 * bodies are the data.
 */
export const settingRoute: RouteObject = {
  path: "setting",
  children: [
    profileRoute,
    shopRoute,
    dataRoute,
    imageRoute,
    syncRoute,
    printerRoute,
    activityRoute,
    policyRoute,
    { index: true, Component: withPhone(Page, PhoneSettingHubPage) },
  ],
  Component: withPhone(Layout, PhoneSettingLayout),
};
