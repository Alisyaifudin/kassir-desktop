import type { ReactNode } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

export function PhoneEmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-6 py-10 text-center", className)}>
      <span
        aria-hidden="true"
        className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        {icon}
      </span>
      <p className="text-base font-medium text-foreground">{title}</p>
      <p className="max-w-xs text-sm text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}

export function PhoneErrorState({
  title = "Gagal memuat data",
  description,
  detail,
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  detail?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "mx-4 my-4 flex flex-col items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-6 text-center",
        className,
      )}
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertCircle className="size-5" />
      </span>
      <p className="text-base font-semibold text-foreground">{title}</p>
      {description === undefined ? null : (
        <p className="max-w-xs text-sm text-muted-foreground">{description}</p>
      )}
      {onRetry === undefined ? null : (
        <Button type="button" variant="outline" className="mt-1 min-h-11" onClick={onRetry}>
          <RotateCcw className="size-4" />
          Coba lagi
        </Button>
      )}
      {detail === undefined ? null : (
        <details className="mt-1 w-full text-left text-xs text-muted-foreground">
          <summary className="cursor-pointer py-1">Detail teknis</summary>
          <p className="mt-1 break-words rounded-md bg-background/70 p-2 font-mono">{detail}</p>
        </details>
      )}
    </div>
  );
}
