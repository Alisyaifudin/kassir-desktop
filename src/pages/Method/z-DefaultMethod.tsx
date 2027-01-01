import { Star } from "lucide-react";
import type { DefaultableKind } from "~/lib/constants";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useSelectDefault } from "./use-select-default";

export function DefaultMethod({
  kind,
  id,
  defVal,
  label,
}: {
  kind: DefaultableKind;
  id: string;
  defVal?: string;
  label: string;
}) {
  const handleClick = useSelectDefault({ kind, id, defVal });
  const isDefault = id === defVal;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-pressed={isDefault}
      aria-label={isDefault ? `${label} adalah metode bawaan` : `Jadikan ${label} metode bawaan`}
      title={isDefault ? "Metode bawaan" : "Jadikan metode bawaan"}
      onClick={handleClick}
      className={cn(
        "size-9 rounded-full",
        isDefault
          ? "bg-primary/10 text-primary hover:bg-primary/15"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <Star className={cn("size-5", isDefault && "fill-current")} />
    </Button>
  );
}
