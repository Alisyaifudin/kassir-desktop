import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Input } from "~/components/ui/input";
import { InputCurrency } from "~/components/ui/input-currency";
import { cn } from "~/lib/utils";

/**
 * Phone-sized form fields for cart lines, extras and manual transactions.
 *
 * Desktop cells commit when an editor closes after the grid selects the cell;
 * on a phone the field itself is the target and is always visible, so these
 * keep a local draft while focused and write the committed value back on
 * blur/Enter.
 */
export function PhoneTextField({
  id,
  label,
  value,
  onCommit,
  placeholder,
  footer,
  className,
  inputClassName,
  disabled,
  compact = false,
}: {
  id?: string;
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  footer?: ReactNode;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  return (
    <label id={id} className={cn("flex min-w-0 flex-col", compact ? "gap-0.5" : "gap-1", className)}>
      <span
        className={cn(
          "text-muted-foreground select-none",
          compact ? "text-[10px] leading-none" : "text-xs",
        )}
      >
        {label}
      </span>
      <Input
        value={draft}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          "min-w-0 rounded-none border border-border bg-background",
          compact ? "h-9 px-2 text-sm" : "h-11 px-3 text-base",
          inputClassName,
        )}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={() => {
          focused.current = false;
          if (draft !== value) onCommit(draft);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      {footer}
    </label>
  );
}

/** A labelled rupiah field that updates the value as it is typed. */
export function PhoneCurrencyField({
  label,
  value,
  onValueChange,
  allowNegative = false,
  placeholder = "0",
  helper,
  className,
  controlClassName,
  disabled,
  ariaLabel,
  compact = false,
}: {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
  allowNegative?: boolean;
  placeholder?: string;
  helper?: ReactNode;
  className?: string;
  controlClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  compact?: boolean;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col", compact ? "gap-0.5" : "gap-1", className)}>
      <span
        className={cn(
          "text-muted-foreground select-none",
          compact ? "text-[10px] leading-none" : "text-xs",
        )}
      >
        {label}
      </span>
      <div
        className={cn(
          "flex min-w-0 items-center rounded-none border border-border bg-background",
          compact ? "h-9 px-2" : "h-11 px-3",
          disabled && "opacity-50",
          controlClassName,
        )}
      >
        <InputCurrency
          aria-label={ariaLabel ?? label}
          value={value}
          allowNegative={allowNegative}
          placeholder={placeholder}
          disabled={disabled}
          onValueChange={onValueChange}
          className={compact ? "text-sm" : "text-base"}
        />
      </div>
      {helper}
    </label>
  );
}

/** A touch-sized integer input whose value is written as it is typed. */
export function PhoneNumberInput({
  value,
  onValueChange,
  placeholder = "0",
  className,
  ariaLabel,
  disabled,
  compact = false,
}: {
  value: number;
  onValueChange: (value: number) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState(value === 0 ? "" : String(value));
  const emitted = useRef(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current && value !== emitted.current) {
      setDraft(value === 0 ? "" : String(value));
      emitted.current = value;
    }
  }, [value]);

  return (
    <Input
      aria-label={ariaLabel}
      inputMode="numeric"
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      className={cn(
        "min-w-0 px-2 text-right tabular-nums",
        compact ? "h-9 text-sm" : "h-11 text-base",
        className,
      )}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        const parsed = Number(draft) || 0;
        if (parsed !== value) onValueChange(parsed);
      }}
      onChange={(event) => {
        const next = event.currentTarget.value.replace(/\D/g, "");
        setDraft(next);
        const parsed = Number(next) || 0;
        emitted.current = parsed;
        onValueChange(parsed);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/** A labelled integer field, for standalone Satuan / Kuantitas flats. */
export function PhoneNumberField({
  label,
  value,
  onValueChange,
  placeholder,
  className,
  inputClassName,
  compact = false,
}: {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  compact?: boolean;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col", compact ? "gap-0.5" : "gap-1", className)}>
      <span
        className={cn(
          "text-muted-foreground select-none",
          compact ? "text-[10px] leading-none" : "text-xs",
        )}
      >
        {label}
      </span>
      <PhoneNumberInput
        value={value}
        onValueChange={onValueChange}
        placeholder={placeholder}
        compact={compact}
        className={cn(
          "rounded-none border border-border bg-background",
          compact ? "px-2 text-sm" : "px-3 text-base",
          inputClassName,
        )}
      />
    </label>
  );
}

/** Minus · value · plus, each side a 44px target. */
export function PhoneQuantityStepper({
  value,
  onValueChange,
  min = 0,
  ariaLabel,
  className,
  compact = false,
}: {
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(String(value));
  }, [value]);

  function commit(raw: string) {
    const parsed = Number(raw.replace(/\D/g, "")) || 0;
    onValueChange(Math.max(min, parsed));
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex min-w-0 items-center overflow-hidden rounded-none border border-border bg-background",
        compact ? "h-8" : "h-11",
        className,
      )}
    >
      <button
        type="button"
        aria-label="Kurangi"
        title="Kurangi"
        disabled={value <= min}
        onClick={() => onValueChange(Math.max(min, value - 1))}
        className={cn(
          "flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-accent disabled:opacity-40",
          compact ? "size-8" : "size-11",
        )}
      >
        <ChevronLeft className={compact ? "size-4" : "size-5"} />
      </button>
      <input
        aria-label={ariaLabel === undefined ? "Kuantitas" : `${ariaLabel} kuantitas`}
        inputMode="numeric"
        value={draft}
        className={cn(
          "min-w-0 flex-1 bg-transparent text-center tabular-nums outline-none",
          compact ? "h-8 text-sm" : "h-11 text-base",
        )}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          if (draft !== String(value)) commit(draft);
        }}
        onChange={(event) => {
          const next = event.currentTarget.value.replace(/\D/g, "");
          setDraft(next);
          const parsed = Number(next);
          if (next !== "" && Number.isFinite(parsed)) onValueChange(Math.max(min, parsed));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      <button
        type="button"
        aria-label="Tambah"
        title="Tambah"
        onClick={() => onValueChange(Math.max(min, value + 1))}
        className={cn(
          "flex shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-accent",
          compact ? "size-8" : "size-11",
        )}
      >
        <ChevronRight className={compact ? "size-4" : "size-5"} />
      </button>
    </div>
  );
}
