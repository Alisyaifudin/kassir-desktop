import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { cn } from "~/lib/utils";
import type { ExtraPreset } from "~/components/cart/types";
import { rupiah } from "~/components/cart/util-rupiah";

/**
 * The charge presets under a search query, replacing the extra rows. Unlike the
 * listing search these are names, not products, so there is no cover to show —
 * just what the charge is and what it defaults to.
 *
 * Arrows move a selection, Enter (or a click) adds the preset, and Up from the
 * top row returns to the search field.
 *
 * It is only rendered once the query has been ranked, so there is no
 * "still searching" state to draw: the list on screen always answers the text in
 * the bar, or the text it was typed from a pause ago.
 */
export function ExtraSearch({
  presets,
  containerRef,
  onPick,
  onExit,
}: {
  presets: ExtraPreset[];
  containerRef: RefObject<HTMLDivElement | null>;
  onPick: (preset: ExtraPreset) => void;
  onExit: () => void;
}) {
  const [selected, setSelected] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // A new query starts again from the first result.
  useEffect(() => setSelected(0), [presets]);

  // Keep the highlighted row visible as the keyboard walks past the fold.
  useEffect(() => {
    itemRefs.current[selected]?.scrollIntoView({ block: "nearest" });
  }, [selected, presets]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (presets.length === 0) return;
    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        if (selected === 0) onExit();
        else setSelected((index) => Math.max(index - 1, 0));
        return;
      case "ArrowDown":
        event.preventDefault();
        setSelected((index) => Math.min(index + 1, presets.length - 1));
        return;
      case "Enter":
        event.preventDefault();
        if (presets[selected] !== undefined) onPick(presets[selected]);
        return;
      case "ArrowRight":
      case "ArrowLeft":
        // One column: horizontal arrows stay in the list instead of moving the
        // grid selection off the search cell behind it.
        event.preventDefault();
        return;
      case "Escape":
        event.preventDefault();
        onExit();
        return;
    }
  }

  return (
    <div
      ref={containerRef}
      role="listbox"
      aria-label="Pilihan biaya tambahan"
      aria-activedescendant={presets.length > 0 ? `extra-option-${selected}` : undefined}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="min-h-0 flex-1 overflow-y-auto outline-none"
    >
      {presets.length === 0 ? (
        <p className="p-4 text-muted-foreground select-none">Tidak ada biaya.</p>
      ) : (
        <div className="divide-y divide-border">
          {presets.map((preset, index) => (
            <button
              key={preset.id}
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
              id={`extra-option-${index}`}
              role="option"
              aria-selected={index === selected}
              type="button"
              onClick={() => onPick(preset)}
              onMouseEnter={() => setSelected(index)}
              className={cn(
                "flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-accent/50",
                index === selected && "bg-primary/10",
              )}
            >
              <span className="min-w-0 truncate text-base font-medium">{preset.name}</span>
              <span className="shrink-0 text-base tabular-nums text-muted-foreground">
                {preset.kind === "percent" ? `${preset.value}%` : rupiah(preset.value)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
