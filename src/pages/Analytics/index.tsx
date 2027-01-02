import { lazy } from "react";
import { RouteObject } from "react-router";
import { RequirePermission } from "~/components/RequirePermission";
import { withPhone } from "~/phone/with-phone";
import Page from "./page";
import PhoneShell from "./PhoneShell";

const Cashflow = lazy(() => import("./Cashflow/page"));
const Profit = lazy(() => import("./Profit/page"));
const Products = lazy(() => import("./Products/page"));
const Time = lazy(() => import("./Time/page"));
const Payments = lazy(() => import("./Payments/page"));
const Network = lazy(() => import("./Network/page"));

const PhoneCashflow = lazy(() => import("./Cashflow/PhonePage"));
const PhoneProfit = lazy(() => import("./Profit/PhonePage"));
const PhoneProducts = lazy(() => import("./Products/PhonePage"));
const PhoneTime = lazy(() => import("./Time/PhonePage"));
const PhonePayments = lazy(() => import("./Payments/PhonePage"));
const PhoneNetwork = lazy(() => import("./Network/PhonePage"));

const ShellRoute = withPhone(Page, PhoneShell);

function GuardedShell() {
  return (
    <RequirePermission permission="analytics.view" fallback="/">
      <ShellRoute />
    </RequirePermission>
  );
}
const CashflowRoute = withPhone(Cashflow, PhoneCashflow);
const ProfitRoute = withPhone(Profit, PhoneProfit);
const ProductsRoute = withPhone(Products, PhoneProducts);
const TimeRoute = withPhone(Time, PhoneTime);
const PaymentsRoute = withPhone(Payments, PhonePayments);
const NetworkRoute = withPhone(Network, PhoneNetwork);

/**
 * `/analytics`: a rail of six questions over one shared period, and the one
 * place on the app's critical path that should stay split.
 *
 * The layout is eager and the six bodies are not. The rail, range bar and bucket
 * control are static; the chart pages load `recharts` only when opened, and the
 * network page loads its canvas code only when needed. A shop that never opens
 * Analytics should not parse any of that, and the `Suspense` around the layout's
 * `Outlet` means switching between the six keeps the chrome and waits on the body.
 */
export const analyticsRoute: RouteObject = {
  path: "analytics",
  Component: GuardedShell,
  children: [
    { index: true, Component: CashflowRoute },
    { path: "profit", Component: ProfitRoute },
    { path: "products", Component: ProductsRoute },
    { path: "time", Component: TimeRoute },
    { path: "payments", Component: PaymentsRoute },
  ],
};

/** The product network keeps the Analytics shell but owns the top-level `/network` URL. */
export const networkRoute: RouteObject = {
  path: "network",
  Component: GuardedShell,
  children: [{ index: true, Component: NetworkRoute }],
};
