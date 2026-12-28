import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { cn } from "~/lib/utils";

export type MultiSelectOption = { value: string; label: string };

/** A labeled multi-select popover: the trigger names the selection, the list is checkboxes. */
export function MultiSelect({
  label,
  options,
  selected,
  onChange,
  id,
}: {
  label: string;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  id: string;
}) {
  const [open, setOpen] = useState(false);
  const chosen = new Set(selected);
  const selectedLabels = options
    .filter((option) => chosen.has(option.value))
    .map((option) => option.label);
  const buttonLabel =
    selectedLabels.length === 0
      ? "Semua"
      : selectedLabels.length === 1
        ? (selectedLabels[0] ?? "1 dipilih")
        : `${selectedLabels.length} dipilih`;

  function toggle(value: string) {
    if (chosen.has(value)) onChange(selected.filter((entry) => entry !== value));
    else onChange([...selected, value]);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          aria-label={`${label}: ${buttonLabel}`}
          className="h-9 w-full justify-between px-3 font-normal"
        >
          <span className="min-w-0 truncate">{buttonLabel}</span>
          <ChevronDown className="size-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-2">
        <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{label}</p>
        <ul className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {options.map((option) => {
            const inputId = `${id}-${option.value}`;
            return (
              <li key={option.value} className="flex items-center gap-2 px-2 py-1">
                <Checkbox
                  id={inputId}
                  checked={chosen.has(option.value)}
                  onCheckedChange={() => toggle(option.value)}
                />
                <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer truncate text-sm">
                  {option.label}
                </label>
              </li>
            );
          })}
        </ul>
        {selected.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn("mt-1 w-full justify-center")}
            onClick={() => onChange([])}
          >
            Kosongkan pilihan
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
