import type { ReactNode, RefObject } from "react";
import type Decimal from "decimal.js";
import { ChevronLeft } from "lucide-react";
import { Button } from "~/components/ui/button";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { cn } from "~/lib/utils";
import { rupiah } from "~/components/cart/util-rupiah";

/** Phone stage stepper: Barang → Tambahan → Pembayaran. */
export function PhoneStageNav<T extends string>({
  stages,
  value,
  labels,
  onChange,
  className,
}: {
  stages: readonly T[];
  value: T;
  labels: Record<T, string>;
  onChange: (stage: T) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Tahap transaksi" className={cn("grid shrink-0 grid-cols-3", className)}>
      {stages.map((stage, index) => {
        const active = stage === value;
        return (
          <button
            key={stage}
            type="button"
            onClick={() => onChange(stage)}
            aria-current={active ? "step" : undefined}
            className={cn(
              "relative flex min-h-10 min-w-0 items-center justify-center gap-1 border-b-[3px] px-1 text-xs leading-none transition-colors",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              active
                ? "border-foreground font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="shrink-0 text-[10px] tabular-nums opacity-70">{index + 1}</span>
            <span className="whitespace-nowrap">{labels[stage]}</span>
            {index < stages.length - 1 ? (
              <span
                aria-hidden="true"
                className="absolute top-1/2 right-0 h-3.5 w-px -translate-y-1/2 bg-border"
              />
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

/** Dibayar and Sisa/Kembalian, pinned just above the checkout footer. */
export function PhonePaymentSummary({
  paid,
  change,
  fix = 0,
  helper,
}: {
  paid: Decimal;
  change: Decimal;
  fix?: number;
  helper?: string | null;
}) {
  const underpaid = change.isNegative();
  return (
    <div
      className="shrink-0 border-t-2 border-foreground bg-background px-2 py-1.5 tabular-nums"
      aria-label="Ringkasan pembayaran"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-[10px] text-muted-foreground select-none">Dibayar</span>
          <span className="text-xs font-medium">{rupiah(paid, fix)}</span>
        </div>
        <div className="flex min-w-0 flex-col items-end">
          <span className="text-[10px] text-muted-foreground select-none">
            {underpaid ? "Sisa" : "Kembalian"}
          </span>
          <span
            className={cn(
              "text-[15px] leading-tight font-bold",
              underpaid && "text-amber-600 dark:text-amber-400",
            )}
          >
            {rupiah(change.abs(), fix)}
          </span>
        </div>
      </div>
      {helper === undefined || helper === null || helper === "" ? null : (
        <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{helper}</p>
      )}
    </div>
  );
}

/**
 * One sticky checkout footer for every phone cart stage and the manual
 * transaction: optional back, total, extra actions, and one primary move.
 * When the move is disabled the reason is written above it.
 */
export function PhoneCheckoutFooter({
  total,
  fix = 0,
  label = "Total",
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  disabledReason,
  onBack,
  backLabel = "Sebelumnya",
  actions,
  stacked = false,
  compact = false,
  ariaLabel,
  className,
}: {
  total: Decimal | null;
  fix?: number;
  label?: string;
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  disabledReason?: string | null;
  onBack?: () => void;
  backLabel?: string;
  actions?: ReactNode;
  stacked?: boolean;
  compact?: boolean;
  ariaLabel: string;
  className?: string;
}) {
  const reason = primaryDisabled ? (disabledReason ?? null) : null;
  const amount =
    total === null ? (
      <span
        aria-hidden="true"
        className={cn(
          "inline-block animate-pulse rounded bg-muted",
          compact ? "h-6 w-20" : "h-7 w-24",
        )}
      />
    ) : (
      <span className={cn("font-bold tabular-nums", compact ? "text-base" : "text-2xl")}>
        {rupiah(total, fix)}
      </span>
    );

  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        "flex flex-none flex-col border-t-2 border-foreground bg-background text-foreground",
        compact
          ? "gap-1 px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
          : "gap-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {stacked ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground select-none">{label}</span>
            {amount}
          </div>
          {reason === null ? null : (
            <p
              role="status"
              className={cn(
                "text-muted-foreground",
                compact ? "text-[10px] leading-tight" : "text-xs",
              )}
            >
              {reason}
            </p>
          )}
          <Button
            type="button"
            className={cn(
              "w-full rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90",
              compact ? "h-10 min-h-10 px-3 text-xs" : "min-h-11",
            )}
            disabled={primaryDisabled}
            title={reason ?? undefined}
            onClick={onPrimary}
          >
            {primaryLabel}
          </Button>
        </>
      ) : (
        <>
          {reason === null ? null : (
            <p
              role="status"
              className={cn(
                "text-muted-foreground",
                compact ? "text-[10px] leading-tight" : "text-xs",
              )}
            >
              {reason}
            </p>
          )}
          <div className="flex min-w-0 items-center gap-2">
            {onBack === undefined ? null : (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={cn(
                  "shrink-0 rounded-none border border-border",
                  compact ? "size-10" : "size-11",
                )}
                aria-label={backLabel}
                title={backLabel}
                onClick={onBack}
              >
                <ChevronLeft className={compact ? "size-4" : "size-5"} />
              </Button>
            )}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <span
                className={cn(
                  "text-muted-foreground select-none",
                  compact ? "text-[10px] leading-tight" : "text-xs",
                )}
              >
                {label}
              </span>
              {total === null ? (
                amount
              ) : (
                <span
                  className={cn(
                    "truncate font-bold tabular-nums",
                    compact ? "text-base" : "text-2xl",
                  )}
                >
                  {rupiah(total, fix)}
                </span>
              )}
            </div>
            {actions}
            <Button
              type="button"
              className={cn(
                "shrink-0 rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90",
                compact ? "h-10 min-h-10 px-3 text-xs" : "min-h-11 px-4",
              )}
              disabled={primaryDisabled}
              title={reason ?? undefined}
              onClick={onPrimary}
            >
              {primaryLabel}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function PhoneConfirmSheet({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Hapus",
  cancelLabel = "Batal",
  onConfirm,
  destructive = true,
  busy = false,
  children,
  icon,
  swipeToClose = false,
  cancelRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  destructive?: boolean;
  busy?: boolean;
  children?: ReactNode;
  icon?: ReactNode;
  swipeToClose?: boolean;
  cancelRef?: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <PhoneSheet
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
      title={title}
      description={description}
      leading={icon}
      swipeToClose={swipeToClose}
      initialFocusRef={cancelRef}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            className="min-h-11 rounded-none border border-border"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            className={cn(
              "min-h-11 rounded-none border",
              destructive ? "border-destructive" : "border-foreground",
            )}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {children}
    </PhoneSheet>
  );
}
