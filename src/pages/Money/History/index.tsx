import { LoaderFunctionArgs, RouteObject, useLoaderData } from "react-router";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneMoneyHistoryPage } from "./phone/MoneyHistoryPage";

function DesktopHistory() {
  const pocketId = useLoaderData<typeof loader>();
  return <Page pocketId={pocketId} />;
}

function PhoneHistory() {
  const pocketId = useLoaderData<typeof loader>();
  return <PhoneMoneyHistoryPage pocketId={pocketId} />;
}

export const moneyHistoryRoute: RouteObject = {
  path: ":pocketId",
  Component: withPhone(DesktopHistory, PhoneHistory),
  loader,
};

function loader({ params }: LoaderFunctionArgs) {
  return params.pocketId!;
}
