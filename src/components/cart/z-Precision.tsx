import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { service } from "~/services";
import type { Draft } from "~/services/transaction";
import { run } from "~/components/cart/run";
import { cn } from "~/lib/utils";

/**
 * How many decimal places money is shown with. Presentation only — the stored
 * numbers keep their full value; this is the `fix` the record is rendered with.
 */
export function Precision({
  draft,
  className,
  layout = "inline",
}: {
  draft: Draft;
  className?: string;
  /** `stacked` puts the label above the select, for the POS options dialog. */
  layout?: "inline" | "stacked";
}) {
  return (
    <div
      className={cn(
        layout === "stacked"
          ? "flex flex-col gap-2"
          : "flex items-center gap-2 pb-1 select-none",
        className,
      )}
    >
      <label
        htmlFor="precision"
        className="text-sm font-medium text-muted-foreground select-none"
      >
        Presisi
      </label>
      <div className={cn("flex items-center gap-2", layout === "inline" && "contents")}>
        <Select
          value={draft.fix.toString()}
          onValueChange={(value) => run(service.transaction.set.fix(draft.id, Number(value)))}
        >
          <SelectTrigger
            id="precision"
            className={cn(layout === "stacked" ? "h-9 w-20 shrink-0" : "h-8 w-[80px]")}
          >
            <SelectValue>{draft.fix}</SelectValue>
          </SelectTrigger>
          <SelectContent className="min-w-[50px]">
            <SelectGroup>
              {Array.from({ length: 6 }).map((_, i) => (
                <SelectItem key={i} value={i.toString()}>
                  {i}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <span
          className={cn(
            "text-sm text-muted-foreground",
            layout === "stacked" && "whitespace-nowrap",
          )}
        >
          belakang koma
        </span>
      </div>
    </div>
  );
}
