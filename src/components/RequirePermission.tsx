import type { PermissionCode } from "~/lib/permissions";
import Redirect from "~/components/Redirect";
import { useCan } from "~/hooks/use-user";

/**
 * Renders its children only when the signed-in account's policy grants
 * `permission`; everyone else is sent to `fallback`. The convention that used to
 * be `AdminOnly` is now one permission code per screen.
 */
export function RequirePermission({
  permission,
  children,
  fallback = "/setting",
}: {
  permission: PermissionCode;
  children: React.ReactNode;
  /** Where a user without the permission is sent. Defaults to the Setting index. */
  fallback?: string;
}) {
  const can = useCan();
  if (!can(permission)) return <Redirect to={fallback} />;
  return <>{children}</>;
}
