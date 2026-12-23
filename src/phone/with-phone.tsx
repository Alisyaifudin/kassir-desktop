import type { ComponentType, ElementType } from "react";
import { useIsPhone } from "~/hooks/use-media-query";

/**
 * Route-level phone switch.
 *
 * The original desktop page component is rendered untouched whenever the
 * viewport is not phone-sized. Only the phone branch is new, so desktop DOM,
 * classes, copy and behavior stay identical to the OG baseline.
 */
export function withPhone(Desktop: ElementType, Phone: ElementType): ComponentType {
  function PhoneAware() {
    const isPhone = useIsPhone();
    return isPhone ? <Phone /> : <Desktop />;
  }
  PhoneAware.displayName = "PhoneAware";
  return PhoneAware;
}
