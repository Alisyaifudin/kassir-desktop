import { LoaderFunctionArgs, RouteObject, useLoaderData } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { PhoneExtraDetailPage } from "../phone/PhoneDetailPage.tsx";
import Page from "./page.tsx";

function DesktopRoute() {
  const id = useLoaderData<typeof loader>();
  return <Page id={id} />;
}

function PhoneRoute() {
  const id = useLoaderData<typeof loader>();
  return <PhoneExtraDetailPage id={id} />;
}

const PhoneAwarePage = withPhone(DesktopRoute, PhoneRoute);

export const extraDetailRoute: RouteObject = {
  Component: PhoneAwarePage,
  loader,
  path: ":id",
};

function loader({ params }: LoaderFunctionArgs) {
  return params.id!;
}
