import type { ReactNode } from "react";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "./use-phone-scroll";

/** Phone shell's `#main-body` scrollport, with phone-only scroll memory. */
export function PhoneMainBody({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const ref = usePhoneScroll(phoneSlot(pathname, search));
  return (
    <div id="main-body" ref={ref} className="min-h-0 flex-1 overflow-y-auto">
      {children}
    </div>
  );
}
