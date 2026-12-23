import { Suspense } from "react";
import { Outlet } from "react-router";
import { NavLink, useLocation } from "~/services/route/react";
import { cn } from "~/lib/utils";
import { rangeQuery } from "./use-range";
import { PhoneRangeControls } from "./PhoneRangeControls";
import { PhoneAnalyticsLoading } from "./phone-parts";

const LEAVES = [
  { to: "/analytics", label: "Arus kas", end: true },
  { to: "/analytics/profit", label: "Laba" },
  { to: "/analytics/products", label: "Produk" },
  { to: "/analytics/time", label: "Waktu" },
  { to: "/analytics/payments", label: "Pembayaran" },
  { to: "/network", label: "Jaringan" },
] as const;

/** Phone analytics shell: section chips, period controls, outlet. */
export default function PhoneShell() {
  const { pathname, search } = useLocation();
  const path = pathname.replace(/\/$/, "");
  const week = path.endsWith("/time");
  const network = path.endsWith("/network");
  const noSeries = week || network || path.endsWith("/payments") || path.endsWith("/products");
  const mode = week ? "week" : path.endsWith("/products") || network ? "product" : "date";
  const query = rangeQuery(search);

  return (
    <main className="flex min-h-full flex-col gap-3 px-4 py-3 pb-4">
      <nav
        aria-label="Bagian analisis"
        className="phone-scroll-x phone-fade-x -mx-4 flex min-h-11 shrink-0 items-center gap-2 px-4"
      >
        {LEAVES.map((leaf) => (
          <NavLink
            key={leaf.to}
            to={{ pathname: leaf.to, search: query }}
            end={"end" in leaf ? leaf.end : false}
            behavior="replace"
            className={({ isActive }) =>
              cn(
                "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm transition-colors",
                isActive
                  ? "border-foreground bg-foreground font-medium text-background"
                  : "border-border bg-card text-muted-foreground hover:bg-muted/60",
              )
            }
          >
            {leaf.label}
          </NavLink>
        ))}
      </nav>

      <header className="flex shrink-0 flex-col gap-2">
        <PhoneRangeControls mode={mode} showInterval={!noSeries} />
      </header>

      <div className="min-w-0 flex-1">
        <Suspense fallback={<PhoneAnalyticsLoading />}>
          <Outlet />
        </Suspense>
      </div>
    </main>
  );
}
