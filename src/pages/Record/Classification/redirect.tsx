import { Navigate, useLocation, type RouteObject } from "react-router";

/** Preserve old `/report/classification?…` links and land on the new records mode. */
function RedirectClassification() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set("view", "classify");
  return <Navigate to={`/records?${params.toString()}`} replace />;
}

export const reportClassificationRoute: RouteObject = {
  Component: RedirectClassification,
  path: "report/classification",
};
