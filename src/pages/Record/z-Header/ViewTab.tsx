import { ListChecks, ReceiptText } from "lucide-react";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useViewMode, type RecordView } from "../use-view";

/**
 * Switch the right pane between reading a record and classifying it. Only shown
 * when the account can read reports; the left list, day and selected record stay
 * shared across the toggle.
 */
export function ViewTab() {
  const { view, setView, canClassify } = useViewMode();
  if (!canClassify) return null;

  const faces: { value: RecordView; label: string; icon: typeof ReceiptText }[] = [
    { value: "detail", label: "Lihat", icon: ReceiptText },
    { value: "classify", label: "Klasifikasi", icon: ListChecks },
  ];

  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-border/50 bg-muted/50 p-0.5">
      {faces.map((face) => (
        <Button
          key={face.value}
          type="button"
          variant="ghost"
          aria-pressed={view === face.value}
          className={cn(
            "h-10 gap-1.5 rounded-md px-3 text-sm font-bold transition-all",
            view === face.value
              ? "bg-background text-primary shadow-sm hover:bg-background"
              : "text-muted-foreground hover:bg-transparent hover:text-foreground",
          )}
          onClick={() => setView(face.value)}
        >
          <face.icon className="size-4" aria-hidden="true" />
          {face.label}
        </Button>
      ))}
    </div>
  );
}
