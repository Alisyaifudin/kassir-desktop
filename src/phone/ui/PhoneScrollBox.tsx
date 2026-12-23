import type { ReactNode } from "react";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "./use-phone-scroll";

/** A phone-only scroll container with remembered position per route/query slot. */
export function PhoneScrollBox({
  suffix,
  className,
  children,
}: {
  suffix?: string;
  className?: string;
  children: ReactNode;
}) {
  const { pathname, search } = useLocation();
  const ref = usePhoneScroll(phoneSlot(pathname, search, suffix));
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
