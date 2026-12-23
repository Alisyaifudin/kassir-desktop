import type { ReactNode } from "react";

/** Compact full-bleed empty state for POS/Restock phone stages. */
export function PhoneCompactEmpty({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-5 text-center">
      <span
        aria-hidden="true"
        className="flex size-9 items-center justify-center rounded-none bg-muted text-muted-foreground"
      >
        {icon}
      </span>
      <p className="text-[13px] font-medium text-foreground">{title}</p>
      <p className="max-w-xs text-[11px] text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}
