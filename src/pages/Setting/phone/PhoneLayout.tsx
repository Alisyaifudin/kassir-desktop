import { Outlet } from "react-router";

/** Phone settings shell: the page's own stacked content, no desktop sidebar. */
export function PhoneSettingLayout() {
  return (
    <div className="flex min-h-full w-full flex-col bg-muted/50 dark:bg-background">
      <Outlet />
    </div>
  );
}
