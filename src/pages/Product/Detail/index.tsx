import { RouteObject } from "react-router";
import { withPhone } from "~/phone/with-phone";
import { imageRoute } from "./Image/index.tsx";
import { detailRoute } from "./Info/index.tsx";
import InfoPage from "./Info/page.tsx";
import { PhoneHistoryPage } from "./Info/phone/PhoneHistoryPage.tsx";
import { perfRoute } from "./Performance/index.tsx";
import { PhoneDetailPage } from "./phone/PhoneDetailPage.tsx";
import Page from "./page.tsx";

const PhoneAwarePage = withPhone(Page, PhoneDetailPage);
const PhoneAwareHistory = withPhone(InfoPage, PhoneHistoryPage);

export const productDetailRoute: RouteObject = {
  Component: PhoneAwarePage,
  path: ":id",
  children: [
    imageRoute,
    detailRoute,
    { path: "history", Component: PhoneAwareHistory },
    perfRoute,
  ],
};
