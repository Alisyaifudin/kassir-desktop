import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { stockStatus } from "../use-filtered";
import { isPublished, type Product } from "~/services/product";

export function PhoneField({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label?: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {label === undefined ? null : (
        <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
          {label}
        </label>
      )}
      {children}
      {hint !== undefined && error === undefined ? (
        <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>
      ) : null}
      {error !== undefined ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

export function PhoneSection({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 px-3 py-3", className)}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold">{title}</h2>
        {action === undefined ? null : (
          <div className="flex shrink-0 items-center gap-2">{action}</div>
        )}
      </div>
      {children}
    </section>
  );
}

export function PhoneHelpSheet({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <Button type="button" className="min-h-11 w-full" onClick={() => onOpenChange(false)}>
          Mengerti
        </Button>
      }
    >
      <div className="flex flex-col gap-3 text-sm leading-relaxed text-foreground">{children}</div>
    </PhoneSheet>
  );
}

export function PhoneSegmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex w-full min-w-0 divide-x divide-border border border-border bg-background",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-10 min-h-10 min-w-0 flex-1 px-2 text-xs font-medium transition-colors",
              active
                ? "bg-foreground text-background"
                : "bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function PhoneStockPill({ product }: { product: Product }) {
  const status = stockStatus(product);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        status === "in" && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
        status === "low" && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
        status === "out" && "bg-destructive/15 text-destructive",
      )}
    >
      Stok {product.stock}
    </span>
  );
}

export function PhoneStatusBadges({ product }: { product: Product }) {
  const published = isPublished(product);
  const loss = product.listings.some(
    (listing) => listing.unit > 0 && listing.price / listing.unit <= product.capital,
  );
  if (published && !loss) return null;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {loss ? (
        <span className="inline-flex items-center rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-medium text-destructive">
          Rugi
        </span>
      ) : null}
      {!published ? (
        <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          Tidak terbit
        </span>
      ) : null}
    </span>
  );
}

export function productCode(product: Product): string | null {
  const codes = [
    ...new Set(
      product.listings
        .map((listing) => listing.code)
        .filter((code): code is string => code !== null && code !== ""),
    ),
  ];
  if (codes.length === 0) return null;
  return codes.length > 1 ? `${codes[0]} (+${codes.length - 1})` : codes[0]!;
}

export function PhoneIconButton({
  label,
  children,
  className,
  ...props
}: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-none border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function PhoneSwitch({
  checked,
  onCheckedChange,
  disabled,
  label,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex h-6 w-11 items-center rounded-full border-2 border-transparent shadow-sm transition-colors",
          checked ? "bg-primary" : "bg-input",
        )}
      >
        <span
          className={cn(
            "pointer-events-none block size-5 rounded-full bg-background shadow transition-transform",
            checked ? "translate-x-5" : "translate-x-0",
          )}
        />
      </span>
    </button>
  );
}
