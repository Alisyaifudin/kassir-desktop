import { useCallback, useEffect, useId, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { Temporal } from "temporal-polyfill";
import { monthNames } from "~/lib/date";
import { tz } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { Popover, PopoverAnchor, PopoverContent } from "~/components/ui/popover";

/**
 * A wheel date-time picker: six columns — day, month, year, hour, minute,
 * second — each showing seven readings with the selected one in the middle as
 * an editable field. The rows above and below are what a step would take,
 * muted, and are absent when the wheel sits on its bound.
 *
 * The value is a `Temporal.PlainDateTime`: a clock face, no zone. The caller owns
 * the conversion (`plainFromEpoch` / `epochFromPlain`), so the picker cannot
 * silently re-interpret a stored instant. The year range is 1900–2100; the day
 * bound follows the chosen month (`31 Jan` → `28/29 Feb` constrains, it never
 * throws).
 *
 * Input: the middle row is a field you can select and type into. Tab walks
 * day → month → year → hour → minute → second and Shift+Tab walks back. The
 * month field is a combobox with a filtered list while typing; an invalid month
 * name is ignored. Numeric fields reject out-of-range input. The mouse wheel
 * over a column, a click on a side row, or the keyboard on the group — ↑/↓ step
 * the active column, ←/→ walk the columns — still work. Everything clamps; a
 * wheel is never allowed to roll past its bound. Scrolling is prevented from
 * escaping to the dialog underneath.
 *
 * `max` (an optional `Temporal.PlainDateTime`) is a wall, not a fence. Nothing
 * is clamped and nothing is greyed: a reading past it is picked like any other,
 * because the operator is allowed to *say* the wrong thing and needs to see it
 * before it is committed. The picker never accuses a pick by itself — it
 * complains only once the caller sets `showError`, which is after a commit was
 * refused (or, for a control with no Simpan of its own, after focus left the
 * field via `onBlur`). The wall is a whole datetime rather than a per-column
 * number because that line prints it: `13:59`, not `13`.
 *
 * Both mouse paths move the strip with a spring (`motion`): the new reading is
 * committed at once, the strip is nudged one row so the frame does not jump,
 * and it settles into the middle. A quick flick keeps its momentum because the
 * spring is retargeted, not restarted. The keyboard steps without the spring —
 * arrow keys are the precise path, and a wheel that animates under them reads
 * as lag.
 */

type Field = "day" | "month" | "year" | "hour" | "minute" | "second";

/**
 * The columns, in reading order — which is also the ←/→ order.
 *
 * Widths are sized for what each column has to hold, not eyeballed: the label
 * (`text-sm`, 14px) is usually the wider of the two — `menit` and `bulan`
 * (which carries `September` at `text-base`, 16px) set the floor. The row height
 * is the matching class below.
 */
const FIELDS: { key: Field; label: string; width: string }[] = [
  { key: "day", label: "hari", width: "w-14" },
  { key: "month", label: "bulan", width: "w-40" },
  { key: "year", label: "tahun", width: "w-20" },
  { key: "hour", label: "jam", width: "w-12" },
  { key: "minute", label: "menit", width: "w-20" },
  { key: "second", label: "detik", width: "w-16" },
];

const MONTHS = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: monthNames[index + 1] ?? "",
}));

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

const FIELD_LABELS: Record<Field, string> = {
  day: "Hari",
  month: "Bulan",
  year: "Tahun",
  hour: "Jam",
  minute: "Menit",
  second: "Detik",
};

function emptyFieldError(field: Field): string {
  return `${FIELD_LABELS[field]} wajib diisi.`;
}

function rangeFieldError(field: Field, min: number, max: number): string {
  return `${FIELD_LABELS[field]} harus antara ${min} dan ${max}.`;
}

/**
 * A wheel row's height: one `text-base` line (16px) with room either side.
 * `leading-none` is load-bearing — the default line-height (24px) is taller than
 * the row, and three of those in a short wheel is exactly the overlap the first
 * cut shipped.
 */
const ROW_CLASS = "h-9 leading-none";

/** The selected row sits in the middle; three neighbours show on each side. */
const CENTER = 3;
const WHEEL_ROWS = CENTER * 2 + 1;

/** How long typed digits stay together before they start a new number. */
const DIGIT_TIMEOUT = 900;

/** Trackpad/mouse-wheel travel, in px, that buys one reading. */
const WHEEL_THRESHOLD = 80;

/**
 * The strip's spring. Slightly under-damped on purpose: it arrives with a hint
 * of overshoot and settles in about a tenth of a second, so a flick reads as a
 * wheel rather than as a list that teleports.
 */
const SHIFT_SPRING = { type: "spring", stiffness: 900, damping: 32, mass: 0.45 } as const;

const TWO_DIGIT: ReadonlySet<Field> = new Set(["day", "hour", "minute", "second"]);

/** One drawn reading; `null` means the column has no such row at its bound. */
type WheelRow = string | null;

function valueOf(plain: Temporal.PlainDateTime, field: Field): number {
  switch (field) {
    case "day":
      return plain.day;
    case "month":
      return plain.month;
    case "year":
      return plain.year;
    case "hour":
      return plain.hour;
    case "minute":
      return plain.minute;
    case "second":
      return plain.second;
  }
}

/**
 * `with()` defaults to `overflow: "constrain"`, which is the behaviour every
 * wheel here wants: 31 January, then February, is the 28th (or 29th).
 */
function withValue(plain: Temporal.PlainDateTime, field: Field, value: number): Temporal.PlainDateTime {
  switch (field) {
    case "day":
      return plain.with({ day: value });
    case "month":
      return plain.with({ month: value });
    case "year":
      return plain.with({ year: value });
    case "hour":
      return plain.with({ hour: value });
    case "minute":
      return plain.with({ minute: value });
    case "second":
      return plain.with({ second: value });
  }
}

function textOf(plain: Temporal.PlainDateTime, field: Field): string {
  if (field === "month") return monthNames[plain.month] ?? "";
  const value = valueOf(plain, field);
  return TWO_DIGIT.has(field) ? String(value).padStart(2, "0") : String(value);
}

/** The inclusive bounds a column may hold. */
function rangeOf(plain: Temporal.PlainDateTime, field: Field): [number, number] {
  switch (field) {
    case "day":
      return [1, plain.daysInMonth];
    case "month":
      return [1, 12];
    case "year":
      return [MIN_YEAR, MAX_YEAR];
    case "hour":
      return [0, 23];
    case "minute":
      return [0, 59];
    case "second":
      return [0, 59];
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function step(
  plain: Temporal.PlainDateTime,
  field: Field,
  delta: 1 | -1,
): Temporal.PlainDateTime {
  const [min, max] = rangeOf(plain, field);
  return withValue(plain, field, clamp(valueOf(plain, field) + delta, min, max));
}

/**
 * Is this reading past the wall? The one comparison the picker makes to complain
 * and the caller makes to hold its commit, so the two can never disagree.
 */
export function isFuture(
  value: Temporal.PlainDateTime,
  max: Temporal.PlainDateTime | undefined,
): boolean {
  return max !== undefined && Temporal.PlainDateTime.compare(value, max) > 0;
}

/**
 * The complaint, naming the wall the way it is picked: `<YYYY mmmm DD, HH.MM>`.
 * The seconds are left off on purpose — they are the picker's finest column and
 * nobody reads a wall to the second.
 */
export function futureTimeError(max: Temporal.PlainDateTime): string {
  const day = String(max.day).padStart(2, "0");
  const hour = String(max.hour).padStart(2, "0");
  const minute = String(max.minute).padStart(2, "0");
  return `Tidak bisa memilih waktu di masa depan setelah ${max.year} ${monthNames[max.month]} ${day}, ${hour}.${minute}`;
}

export function DateTime({
  value,
  max,
  showError = false,
  onBlur,
  onChange,
  className,
}: {
  value: Temporal.PlainDateTime;
  /**
   * The wall, if any: a reading past it stays pickable, and `isFuture` is the
   * comparison the caller uses to hold its commit.
   */
  max?: Temporal.PlainDateTime;
  /**
   * Reveal the wall's complaint. Off until the caller has something to refuse:
   * a pick is never accused while it is still being made.
   */
  showError?: boolean;
  /** Focus left the group — the only "done" a picker with no submit has. */
  onBlur?: () => void;
  onChange: (value: Temporal.PlainDateTime) => void;
  className?: string;
}) {
  const [active, setActive] = useState<Field>("day");
  const [focused, setFocused] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const digits = useRef<{ field: Field; text: string; timer: ReturnType<typeof setTimeout> } | null>(
    null,
  );
  // Emitting updates the ref before React re-renders: a fast wheel fires several
  // events per frame, and each step must chain from the previous one rather than
  // from the value the last render saw.
  const valueRef = useRef(value);
  valueRef.current = value;

  /** Emit only a real move: a clamped edge emits an equal value, not a write. */
  function emit(next: Temporal.PlainDateTime) {
    if (next.equals(valueRef.current)) return;
    valueRef.current = next;
    onChange(next);
  }

  /** One step of a column — the shared path for arrow keys and the wheels. */
  function stepOnce(field: Field, delta: 1 | -1) {
    const next = step(valueRef.current, field, delta);
    if (next.equals(valueRef.current)) return;
    setActive(field);
    emit(next);
  }

  /** A clicked row may be more than one step away from the middle. */
  function stepBy(field: Field, delta: number) {
    if (delta === 0) {
      setActive(field);
      return;
    }
    let next = valueRef.current;
    const direction = delta > 0 ? 1 : -1;
    for (let index = 0; index < Math.abs(delta); index += 1) {
      next = step(next, field, direction);
    }
    if (next.equals(valueRef.current)) return;
    setActive(field);
    emit(next);
  }

  /** Direct input from the middle row: only a value inside the field's range commits. */
  function setField(field: Field, nextValue: number) {
    const [min, maxValue] = rangeOf(valueRef.current, field);
    if (!Number.isInteger(nextValue) || nextValue < min || nextValue > maxValue) return;
    const next = withValue(valueRef.current, field, nextValue);
    setActive(field);
    if (next.equals(valueRef.current)) return;
    emit(next);
  }

  const reportFieldError = useCallback((field: Field, message: string | null) => {
    setFieldErrors((previous) => {
      const current = previous[field] ?? null;
      if (current === message) return previous;
      const next = { ...previous };
      if (message === null) delete next[field];
      else next[field] = message;
      return next;
    });
  }, []);

  /**
   * The stored value for an invalid field falls back to that component of *now*
   * — today's year, current month, current hour — while the rest of the stored
   * reading stays. The field's own display draft can remain invalid until the
   * picker is left. Returns the valid fallback text.
   */
  function fallbackFieldToNow(field: Field): string {
    const current = valueRef.current;
    const now = Temporal.Now.plainDateTimeISO(tz);
    const [min, maxValue] = rangeOf(current, field);
    const fallback = clamp(valueOf(now, field), min, maxValue);
    const next = withValue(current, field, fallback);
    setActive(field);
    if (!next.equals(current)) emit(next);
    return textOf(next, field);
  }

  useEffect(() => {
    return () => {
      if (digits.current !== null) clearTimeout(digits.current.timer);
    };
  }, []);

  function typeDigit(digit: string) {
    const field = active;
    const previous = digits.current !== null && digits.current.field === field ? digits.current.text : "";
    if (digits.current !== null) clearTimeout(digits.current.timer);
    const limit = field === "year" ? 4 : 2;
    const text = (previous + digit).slice(-limit);
    const timer = setTimeout(() => {
      digits.current = null;
    }, DIGIT_TIMEOUT);
    digits.current = { field, text, timer };
    const [min, hardMax] = rangeOf(valueRef.current, field);
    emit(withValue(valueRef.current, field, clamp(Number(text), min, hardMax)));
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target;
    // Tab walks the six input fields in reading order; Shift+Tab walks back.
    if (
      event.key === "Tab" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      target instanceof HTMLInputElement &&
      target.dataset.dateField !== undefined
    ) {
      const inputs = Array.from(
        event.currentTarget.querySelectorAll<HTMLInputElement>("input[data-date-field]"),
      );
      const index = inputs.indexOf(target);
      const next = inputs[index + (event.shiftKey ? -1 : 1)];
      if (next !== undefined) {
        event.preventDefault();
        next.focus();
        next.select();
      }
      return;
    }
    // An open input owns its own keys (typing, caret movement, the month list).
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const index = FIELDS.findIndex((field) => field.key === active);
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        stepOnce(active, -1);
        return;
      case "ArrowDown":
        event.preventDefault();
        stepOnce(active, 1);
        return;
      case "ArrowLeft": {
        event.preventDefault();
        const next = FIELDS[Math.max(0, index - 1)];
        if (next !== undefined) setActive(next.key);
        return;
      }
      case "ArrowRight": {
        event.preventDefault();
        const next = FIELDS[Math.min(FIELDS.length - 1, index + 1)];
        if (next !== undefined) setActive(next.key);
        return;
      }
      default:
        if (/^\d$/.test(event.key)) {
          event.preventDefault();
          typeDigit(event.key);
        }
    }
  }

  // The wall is the caller's and the moment to speak is the caller's: nothing
  // here is clamped, and the complaint waits for `showError`.
  const error = showError && max !== undefined && isFuture(value, max) ? futureTimeError(max) : null;
  const errorId = useId();
  const fieldErrorLines = FIELDS.flatMap(({ key }) => {
    const message = fieldErrors[key];
    return message === undefined ? [] : [message];
  });
  const hasErrors = fieldErrorLines.length > 0 || error !== null;

  function renderWheel(field: (typeof FIELDS)[number]) {
    const [min, hardMax] = rangeOf(value, field.key);
    const current = valueOf(value, field.key);
    // The column's own bound is the calendar's, never the wall's: a reading
    // past the wall is still reachable — the error line is what stops it from
    // being committed.
    const rows: WheelRow[] = [];
    for (let offset = -CENTER; offset <= CENTER; offset += 1) {
      const target = current + offset;
      rows.push(
        target < min || target > hardMax
          ? null
          : textOf(withValue(value, field.key, target), field.key),
      );
    }
    return (
      <Wheel
        key={field.key}
        field={field.key}
        label={field.label}
        width={field.width}
        min={min}
        max={hardMax}
        current={current}
        rows={rows}
        active={focused && active === field.key}
        onSelect={() => setActive(field.key)}
        onStep={(delta) => stepBy(field.key, delta)}
        onSet={(next) => setField(field.key, next)}
        onFallback={() => fallbackFieldToNow(field.key)}
        onError={reportFieldError}
      />
    );
  }

  return (
    <div className="flex min-w-0 max-w-full flex-col items-start gap-1.5">
      <div
        role="group"
        aria-label="Waktu"
        aria-invalid={hasErrors ? true : undefined}
        aria-describedby={error === null ? undefined : errorId}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) return;
          setFocused(false);
          onBlur?.();
        }}
        className={cn(
          "flex max-w-full flex-col overflow-hidden rounded-xl border bg-card shadow-sm outline-none sm:flex-row",
          focused && "ring-2 ring-primary/30",
          hasErrors && "border-destructive/60",
          className,
        )}
      >
        <div className="flex items-start gap-1 overflow-x-auto px-3 py-3">
          {FIELDS.slice(0, 3).map(renderWheel)}
        </div>
        <div className="mx-3 h-px shrink-0 bg-border sm:mx-0 sm:my-3 sm:h-auto sm:w-px" />
        <div className="flex items-start gap-1 overflow-x-auto px-3 py-3">
          {FIELDS.slice(3).map(renderWheel)}
        </div>
      </div>
      {fieldErrorLines.map((message, index) => (
        <p
          key={`${message}-${index}`}
          role="alert"
          className="max-w-sm text-sm text-destructive"
        >
          {message}
        </p>
      ))}
      {error === null ? null : (
        <p id={errorId} role="alert" className="max-w-xs text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * One column. It owns its strip's motion: the spring is what turns a wheel event
 * or a side-row click into a movement instead of a jump, and owning it here
 * keeps six columns from sharing one offset. The centre row is the editable
 * field; the month field is a combobox that filters its suggestions while typing.
 */
function Wheel({
  field,
  label,
  width,
  min,
  max,
  current,
  rows,
  active,
  onSelect,
  onStep,
  onSet,
  onFallback,
  onError,
}: {
  field: Field;
  label: string;
  width: string;
  min: number;
  max: number;
  current: number;
  rows: WheelRow[];
  active: boolean;
  onSelect: () => void;
  onStep: (delta: number) => void;
  onSet: (value: number) => void;
  onFallback: () => string;
  onError: (field: Field, message: string | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const reduceMotion = useReducedMotion();
  const display = rows[CENTER] ?? "";
  const [draft, setDraft] = useState(display);
  const [error, setError] = useState<string | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [monthActive, setMonthActive] = useState<number | null>(null);
  // Row units, not pixels: the strip is seven rows tall, so one row is 1/7 of
  // it and the transform stays correct when the type scale changes. Bound as
  // `transform`, not `y`: `y` takes pixels, and a percentage there is silently
  // dropped, which is a wheel that never moves.
  const shift = useMotionValue(0);
  const transform = useTransform(shift, (row) => `translateY(${(row * 100) / WHEEL_ROWS}%)`);
  const settle = useRef<ReturnType<typeof animate> | null>(null);

  // The wheel event and outside writes can change the value while the field is
  // not focused; keep its text in step then. While focused, the draft belongs to
  // the typing session so a half-typed number is not overwritten.
  useEffect(() => {
    if (error === null && document.activeElement !== inputRef.current) setDraft(display);
  }, [display, error]);

  useEffect(() => {
    onError(field, error);
  }, [field, error, onError]);

  useEffect(
    () => () => {
      settle.current?.stop();
    },
    [],
  );

  /** Move the strip by `delta` rows with the commit, then spring it back to rest. */
  function nudge(delta: number) {
    if (reduceMotion) return;
    const velocity = shift.getVelocity();
    shift.jump(shift.get() + delta);
    settle.current?.stop();
    settle.current = animate(shift, 0, { ...SHIFT_SPRING, velocity });
  }

  /** A step, refused only when the column has no row there (its hard bound). */
  function requestStep(delta: number) {
    const target = rows[CENTER + delta];
    if (target === null || target === undefined) return;
    nudge(delta);
    onStep(delta);
  }
  // The wheel listener is attached once, so it reads the step through a ref.
  const requestRef = useRef(requestStep);
  requestRef.current = requestStep;

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    // `wheel` must be non-passive to keep the dialog from scrolling under the
    // pointer — React's synthetic listener is passive, so bind it by hand.
    let accumulated = 0;
    const handler = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      // One notch of a mouse is ~100px; a trackpad flick is a stream of small
      // deltas. Step once per threshold of travel so both feel the same, and
      // keep the remainder so a flick keeps going. Some mice report lines or
      // pages instead of pixels, which would need dozens of notches otherwise.
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      accumulated += event.deltaY * unit;
      if (Math.abs(accumulated) < WHEEL_THRESHOLD) return;
      const delta: 1 | -1 = accumulated > 0 ? 1 : -1;
      accumulated -= delta * WHEEL_THRESHOLD;
      requestRef.current(delta);
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  function rejectInput() {
    if (inputRef.current !== null) inputRef.current.value = draft;
  }

  function handleNumericChange(raw: string) {
    if (!/^-?\d*$/.test(raw)) {
      rejectInput();
      return;
    }
    setDraft(raw);
    if (raw === "") {
      setError(emptyFieldError(field));
      onFallback();
      return;
    }
    const value = Number(raw);
    if (raw === "-" || !Number.isInteger(value) || value < min || value > max) {
      setError(rangeFieldError(field, min, max));
      onFallback();
      return;
    }
    setError(null);
    onSet(value);
  }

  const monthQuery = field === "month" ? draft.trim().toLowerCase() : "";
  const filteredMonths =
    field !== "month"
      ? []
      : monthQuery === ""
        ? MONTHS
        : MONTHS.filter(
            (month) =>
              month.label.toLowerCase().includes(monthQuery) ||
              String(month.value).startsWith(monthQuery),
          );

  function handleMonthChange(raw: string) {
    setDraft(raw);
    setMonthOpen(true);
    setMonthActive(null);
    const query = raw.trim().toLowerCase();
    if (query === "") {
      setError(emptyFieldError(field));
      onFallback();
      return;
    }
    const match = MONTHS.find(
      (month) => month.label.toLowerCase() === query || String(month.value) === query,
    );
    if (match !== undefined) {
      setError(null);
      onSet(match.value);
      return;
    }
    setError("Bulan tidak valid. Pilih salah satu bulan.");
    onFallback();
  }

  function selectMonth(month: { value: number; label: string }) {
    setDraft(month.label);
    setMonthOpen(false);
    setMonthActive(null);
    setError(null);
    onSet(month.value);
    inputRef.current?.focus();
  }

  function handleMonthKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!monthOpen) {
        setMonthOpen(true);
        return;
      }
      if (filteredMonths.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setMonthActive((index) => {
        if (filteredMonths.length === 0) return null;
        if (index === null) return step === 1 ? 0 : filteredMonths.length - 1;
        return (index + step + filteredMonths.length) % filteredMonths.length;
      });
      return;
    }
    if (event.key === "Enter" && monthOpen) {
      const option =
        monthActive !== null
          ? filteredMonths[monthActive]
          : filteredMonths.length === 1
            ? filteredMonths[0]
            : undefined;
      if (option !== undefined) {
        event.preventDefault();
        selectMonth(option);
      }
      return;
    }
    if (event.key === "Escape" && monthOpen) {
      event.preventDefault();
      event.stopPropagation();
      setMonthOpen(false);
      setMonthActive(null);
      inputRef.current?.select();
    }
  }

  function handleFocus(event: React.FocusEvent<HTMLInputElement>) {
    onSelect();
    event.currentTarget.select();
  }

  function handleBlur() {
    if (field === "month") {
      setMonthOpen(false);
      setMonthActive(null);
    }
    // An invalid draft stays on screen (with its error) while the stored value
    // has already fallen back to the current moment; blurring another valid
    // field only normalizes the display.
    if (error === null) setDraft(display);
  }

  const input = (
    <input
      ref={inputRef}
      data-date-field={field}
      aria-label={label}
      role={field === "month" ? "combobox" : undefined}
      aria-expanded={field === "month" ? monthOpen : undefined}
      aria-controls={field === "month" && monthOpen ? listId : undefined}
      aria-autocomplete={field === "month" ? "list" : undefined}
      autoComplete="off"
      spellCheck={false}
      inputMode={field === "month" ? "text" : "numeric"}
      value={draft}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onMouseDown={(event) => {
        // A plain click would move the caret to where the pointer landed and
        // collapse the selection the focus just made. Keep the whole reading
        // selected until the operator types over it.
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.select();
        onSelect();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onChange={(event) => {
        const raw = event.currentTarget.value;
        if (field === "month") handleMonthChange(raw);
        else handleNumericChange(raw);
      }}
      onKeyDown={field === "month" ? handleMonthKeyDown : undefined}
      className="h-9 w-full min-w-0 rounded-md border-0 bg-transparent px-1 text-center text-base font-semibold tabular-nums text-primary-foreground shadow-none outline-none placeholder:text-primary-foreground/50 focus-visible:ring-0"
    />
  );

  const fieldInput =
    field === "month" ? (
      <Popover open={monthOpen} onOpenChange={setMonthOpen}>
        <PopoverAnchor asChild>{input}</PopoverAnchor>
        <PopoverContent
          data-combobox-list=""
          align="center"
          sideOffset={6}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => {
            if (
              event.target instanceof Node &&
              inputRef.current?.contains(event.target) === true
            ) {
              event.preventDefault();
            }
          }}
          className="w-44 p-1"
        >
          {filteredMonths.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">Bulan tidak ditemukan</p>
          ) : (
            <ul
              id={listId}
              role="listbox"
              aria-label={label}
              className="max-h-60 overflow-y-auto"
            >
              {filteredMonths.map((month, index) => (
                <li
                  key={month.value}
                  role="option"
                  aria-selected={month.value === current}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setMonthActive(index)}
                  onClick={() => selectMonth(month)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-base transition-colors",
                    index === monthActive
                      ? "bg-accent text-accent-foreground"
                      : "hover:bg-accent/50",
                    month.value === current && "font-semibold",
                  )}
                >
                  {month.label}
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
    ) : (
      input
    );

  return (
    <div className={cn("flex flex-col items-center gap-1.5", width)}>
      <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase select-none">
        {label}
      </span>
      <div
        ref={ref}
        id={`date-time-${field}`}
        role="spinbutton"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={current}
        aria-valuetext={rows[CENTER] ?? ""}
        data-active={active ? "true" : "false"}
        onClick={onSelect}
        className={cn(
          "relative w-full overflow-hidden rounded-lg transition-colors",
          active && "bg-primary/5 ring-1 ring-primary/40",
        )}
      >
        <motion.div data-slide={field} className="flex flex-col" style={{ transform }}>
          {rows.map((row, index) =>
            index === CENTER ? (
              <div
                key={index}
                onClick={onSelect}
                className="flex h-9 items-center justify-center rounded-md bg-primary shadow-sm"
              >
                {fieldInput}
              </div>
            ) : row === null ? (
              <span key={index} aria-hidden className={cn("block", ROW_CLASS)} />
            ) : (
              <div
                key={index}
                onClick={(event) => {
                  event.stopPropagation();
                  requestStep(index - CENTER);
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-center rounded-md text-sm text-muted-foreground/60 tabular-nums transition-colors select-none hover:bg-muted hover:text-foreground",
                  ROW_CLASS,
                )}
              >
                {row}
              </div>
            ),
          )}
        </motion.div>
      </div>
    </div>
  );
}
