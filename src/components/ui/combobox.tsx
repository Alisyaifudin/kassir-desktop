import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useDebounce } from "use-debounce";
import { CheckIcon, ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { cn } from "~/lib/utils";
import { SEARCH_DELAY } from "~/lib/constants";
import { Input } from "./input";
import { Popover, PopoverAnchor, PopoverContent } from "./popover";

export type ComboboxOption = {
  /** Stored value. */
  value: string;
  /** Display text shown in the field and the list; falls back to `value`. */
  label?: string;
};

function labelFor(value: string, options: readonly ComboboxOption[]): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

/**
 * The text of the "create" row for what is typed, or `null` to offer no row.
 *
 * A row is offered only for text the list does not already hold: an exact hit —
 * `Minuman` for `minuman` — is a pick, not a new value, and creating it again is
 * the duplicate the store refuses. `createLabel` can return `null` as well, which
 * is how a caller vetoes a name it knows the list cannot be asked about: an
 * "adder" field only ever shows the options it does *not* hold, so a name already
 * on the record is absent from `options` and still must not be created twice.
 */
function createTextFor(
  text: string,
  values: ReadonlyMap<string, string>,
  createLabel: ((text: string) => string | null) | undefined,
  onCreate: ((text: string) => void) | undefined,
): string | null {
  const candidate = text.trim();
  if (onCreate === undefined || candidate === "") return null;
  if (values.has(candidate.toLowerCase())) return null;
  const label = createLabel === undefined ? candidate : createLabel(candidate);
  return label === null || label === "" ? null : label;
}

/**
 * Text input with a filterable suggestion list, showing each option's `label`
 * while storing its `value` (like a select that also accepts free text).
 *
 * Typing works against both: a keystroke that exactly matches a label or value
 * resolves to that option's value, anything else is kept as typed — so custom
 * entries (`karton`) still survive. Selecting (and blurring) normalizes the
 * field back to the canonical label.
 *
 * The list is a real listbox: the input keeps focus and drives it with
 * `aria-activedescendant`, arrow keys, and Enter. The highlight starts empty, so
 * Enter submits the surrounding form until an arrow key arms a row — the same
 * rule the Shop search overlay uses.
 *
 * `onCreate` adds the other half of "select that also accepts free text": the row
 * that turns the typed text into a value the list does not have yet. It sits above
 * the list, so a near-miss query can still be created while its suggestions are
 * on screen.
 */
export function Combobox({
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  emptyText = "Tidak ada pilihan",
  className,
  createLabel,
  onCreate,
  adder = false,
  clearable = false,
  clearLabel = "Bersihkan isian",
  "aria-label": ariaLabel,
  id,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly ComboboxOption[];
  placeholder?: string;
  disabled?: boolean;
  emptyText?: string;
  className?: string;
  /**
   * The row offering to turn the typed text into a value the list does not hold —
   * given the text, so it can quote it. `null` hides the row. When the field's
   * text matches nothing and this row is the only one, Enter uses it.
   */
  createLabel?: (text: string) => string | null;
  /** Called with the typed text when that row is used. */
  onCreate?: (text: string) => void;
  /**
   * An "adder" field holds no value of its own, only a query: a category picker
   * whose picks are badges above it. Typing therefore reports nothing, and the box
   * is cleared after a pick and after a create instead of keeping the label.
   */
  adder?: boolean;
  /** Show an `x` button that clears the field back to empty when it has text. */
  clearable?: boolean;
  /** Accessible name for the clear button. */
  clearLabel?: string;
  "aria-label"?: string;
  id?: string;
}) {
  const [text, setText] = useState(() => labelFor(value, options));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  // Both spellings resolve to the stored value, so typing "Ecer" or "retail"
  // agrees on `retail`.
  const valuesByNeedle = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of options) {
      map.set(option.value.toLowerCase(), option.value);
      if (option.label) map.set(option.label.toLowerCase(), option.value);
    }
    return map;
  }, [options]);

  // Keep the field in step with external writes (form reset, draft reload).
  // `setText` bails out when unchanged, so an unstable `options` identity is safe.
  useEffect(() => {
    setText(labelFor(value, options));
  }, [value, options]);

  // The list narrows on the settled text, not on every keystroke: with a catalog
  // of every customer or product name, filtering and re-rendering the whole
  // listbox between keys is what made the field itself feel slow.
  const [query] = useDebounce(text.trim().toLowerCase(), SEARCH_DELAY);
  // An exact hit means a value field already reads as a chosen value — show the full
  // list again rather than a single self-match. An adder holds no value at all, so
  // its text is only ever a query: "sampo" typed into it must keep narrowing to
  // `sampo` instead of flipping the list back open on the last keystroke.
  const browsing = query === "" || (!adder && valuesByNeedle.has(query));

  const filtered = useMemo(() => {
    if (browsing) return options;
    return options.filter(
      (option) =>
        option.value.toLowerCase().includes(query) ||
        (option.label ?? "").toLowerCase().includes(query),
    );
  }, [options, query, browsing]);

  // The create row's text, or `null` when the field offers none. Read by the
  // keyboard handler below, so it is derived before it.
  const createText = createTextFor(text, valuesByNeedle, createLabel, onCreate);

  // A new query or a fresh open re-arms against nothing.
  useEffect(() => {
    setActive(null);
  }, [query, open]);

  // Keep the highlighted row inside the scroll viewport.
  useEffect(() => {
    if (!open || active === null) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  function select(option: ComboboxOption) {
    setText(adder ? "" : (option.label ?? option.value));
    onValueChange(option.value);
    setOpen(false);
    inputRef.current?.focus();
  }

  /** The typed text is not in the list: hand it to the caller to create. */
  function create() {
    const name = text.trim();
    if (name === "" || onCreate === undefined) return;
    onCreate(name);
    setText(adder ? "" : name);
    setOpen(false);
    inputRef.current?.focus();
  }

  function clear() {
    setText("");
    onValueChange("");
    setOpen(false);
    inputRef.current?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const last = filtered.length - 1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(filtered.length === 0 ? null : event.key === "ArrowDown" ? 0 : last);
        return;
      }
      if (filtered.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) =>
        current === null ? (step === 1 ? 0 : last) : (current + step + filtered.length) % filtered.length,
      );
      return;
    }
    // Enter uses what the field is showing: the armed row if an arrow key picked
    // one, otherwise the create row. Both are driven by the text, not by the
    // debounced list, so a fast typist is not told to wait for the list. With
    // neither to use — nothing typed, or a query that already names an option —
    // Enter falls through to the surrounding form, as it always has.
    if (event.key === "Enter" && open) {
      if (active !== null && filtered[active] !== undefined) {
        event.preventDefault();
        select(filtered[active]);
        return;
      }
      if (createText !== null) {
        event.preventDefault();
        create();
        return;
      }
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  const activeOption = open && active !== null ? filtered[active] : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={rootRef} className={cn("relative", className)}>
          <Input
            ref={inputRef}
            id={id}
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeOption === undefined ? undefined : `${listId}-${active}`}
            autoComplete="off"
            spellCheck={false}
            value={text}
            disabled={disabled}
            placeholder={placeholder}
            onChange={(event) => {
              const next = event.currentTarget.value;
              setText(next);
              // An adder's text is a query, not a value: reporting it would file
              // the half-typed word as a pick on the very first keystroke.
              if (!adder) onValueChange(valuesByNeedle.get(next.trim().toLowerCase()) ?? next);
              setOpen(true);
            }}
            onBlur={() => setText(labelFor(value, options))}
            // A picker opens when you click into it. Until this existed the list
            // only appeared after a keystroke or the chevron, so a field whose
            // whole purpose is choosing from a list looked like a text box — and
            // on a screen with six of them in a column, that reads as broken.
            // `onClick`, not `onFocus`: tabbing through a form must not pop a
            // listbox open on every stop.
            onClick={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            // `pr-9` leaves room for the chevron button. The caller's `className`
            // goes on the *input*, which is the field itself — the prop was
            // declared and never applied, so it silently did nothing until the
            // report's category cell needed to colour one.
            className={cn(clearable ? "pr-14" : "pr-9", className)}
          />
          {clearable && text !== "" ? (
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label={clearLabel}
              title={clearLabel}
              onMouseDown={(event) => event.preventDefault()}
              onClick={clear}
              className="absolute inset-y-0 right-8 flex items-center px-2 text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <XIcon className="size-4" />
            </button>
          ) : null}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Tampilkan pilihan"
            onClick={() => {
              setOpen((current) => !current);
              inputRef.current?.focus();
            }}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <ChevronDownIcon
              className={cn("size-4 opacity-50 transition-transform", open && "rotate-180")}
            />
          </button>
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="start"
        sideOffset={4}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        // The anchor is not a PopoverTrigger, so Radix would dismiss on a click
        // inside the field itself. Keep it open; the chevron owns toggling.
        onPointerDownOutside={(event) => {
          if (rootRef.current?.contains(event.target as Node)) event.preventDefault();
        }}
        // At least as wide as the field, and as wide as its widest row when that
        // is wider. The old fixed `w-[trigger-width]` made the list exactly as
        // narrow as the input, so every long option — and the "add this" row,
        // which carries a whole sentence — was truncated to `Tambahk…` in any
        // field narrower than the words. Capped so a list of long product names
        // cannot run off the window.
        className="min-w-[var(--radix-popover-trigger-width)] w-auto max-w-[var(--radix-popover-content-available-width)] overflow-hidden p-1"
        // A handle for a host that portals its own layers *around* this one — a
        // Dialog counts a press in here as an outside interaction and would close
        // on the pick. See the filter dialog's `onInteractOutside`.
        data-combobox-list=""
      >
        {createText === null ? null : (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={create}
            // `items-start`, not `items-center`: this row wraps, and the icon
            // belongs beside the first line rather than floating between two.
            className="flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-base text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <PlusIcon className="mt-0.5 size-4 shrink-0" />
            {/*
              Wraps, unlike an option's label. An option is one name and reads
              fine cut short at the viewport's edge; this row is a sentence — the
              verb plus whatever was typed — and `Tambahk…` asks the operator to
              press Enter on something they cannot read. The row's whole job is to
              say what will be created.
            */}
            <span className="min-w-0 break-words">{createText}</span>
          </button>
        )}

        {filtered.length === 0 && createText === null ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">{emptyText}</p>
        ) : null}

        {filtered.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-72 overflow-y-auto"
          >
            {filtered.map((option, index) => {
              const selected = option.value === value;
              return (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => select(option)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-base transition-colors",
                    index === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
                  )}
                >
                  <span className="truncate">{option.label ?? option.value}</span>
                  {selected ? <CheckIcon className="size-4 shrink-0" /> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
