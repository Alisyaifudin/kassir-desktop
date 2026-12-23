import { LoaderFunctionArgs, useLoaderData, type RouteObject } from "react-router";
import Page from "./page";
import { withPhone } from "~/phone/with-phone";
import { PhoneRecordItemPage } from "../phone/RecordItemPage";

/**
 * One record, in full: the receipt it prints and the ledger behind it. Mounted at
 * `/records/:recordId`, which the records pane, the comprehensive search, the debt
 * table and the analytics tables all link to.
 */
function DesktopItem() {
  const recordId = useLoaderData<typeof loader>();
  return <Page recordId={recordId} />;
}

function PhoneItem() {
  const recordId = useLoaderData<typeof loader>();
  return <PhoneRecordItemPage recordId={recordId} />;
}

export const itemRoute: RouteObject = {
  path: ":recordId",
  Component: withPhone(DesktopItem, PhoneItem),
  loader,
};

function loader({ params }: LoaderFunctionArgs) {
  return params.recordId!;
}
