import { Plus } from "lucide-react";
import { Link } from "~/services/route/react";
import { cn } from "~/lib/utils";

const FAB_CLASS =
  "absolute right-3 bottom-3 z-20 inline-flex size-14 shrink-0 items-center justify-center rounded-full border border-foreground bg-foreground p-0 text-background transition-colors hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** Phone list-page create action: a circular bottom-right FAB that navigates. */
export function PhoneFabLink({
  to,
  label,
  className,
}: {
  to: string;
  label: string;
  className?: string;
}) {
  return (
    <Link
      to={to}
      behavior="push"
      aria-label={label}
      title={label}
      className={cn(FAB_CLASS, className)}
    >
      <Plus className="size-6" aria-hidden="true" />
    </Link>
  );
}

/** Phone list-page create action: a circular bottom-right FAB that opens a sheet. */
export function PhoneFabButton({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        FAB_CLASS,
        "disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    >
      <Plus className="size-6" aria-hidden="true" />
    </button>
  );
}
