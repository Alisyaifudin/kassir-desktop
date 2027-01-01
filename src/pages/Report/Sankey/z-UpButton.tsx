import { ArrowUp } from "lucide-react";

/** Steps one level back up the drill tree (or closes the expansion at the root). */
export function UpButton({ onUp }: { onUp: () => void }) {
  return (
    <button
      type="button"
      onClick={onUp}
      aria-label="Naik satu tingkat"
      title="Naik satu tingkat"
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowUp className="size-4" />
      Naik
    </button>
  );
}
