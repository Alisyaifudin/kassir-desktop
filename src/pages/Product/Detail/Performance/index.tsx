import { RouteObject } from "react-router";
import { lazy, Suspense } from "react";
import { withPhone } from "~/phone/with-phone";
import { Loading } from "../z-Loading";

const DesktopPage = lazy(() => import("./page.tsx"));
const PhonePage = lazy(() => import("./phone/PhonePerformancePage.tsx").then((module) => ({
  default: module.PhonePerformancePage,
})));

function DesktopRoute() {
  return (
    <Suspense fallback={<Loading />}>
      <DesktopPage />
    </Suspense>
  );
}

function PhoneRoute() {
  return (
    <Suspense fallback={<Loading />}>
      <PhonePage />
    </Suspense>
  );
}

const PhoneAwarePage = withPhone(DesktopRoute, PhoneRoute);

export const perfRoute: RouteObject = {
  Component: PhoneAwarePage,
  path: "performance",
};
