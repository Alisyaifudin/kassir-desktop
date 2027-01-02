import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useViewMode, type RecordView } from "../use-view";

/** Phone toggle between the record detail and the classifier. */
export function PhoneViewTab() {
  const { view, setView, canClassify } = useViewMode();
  if (!canClassify) return null;

  const faces: { value: RecordView; label: string }[] = [
    { value: "detail", label: "Lihat" },
    { value: "classify", label: "Klasifikasi" },
  ];

  return (
    <div className="grid grid-cols-2 divide-x divide-border border-b border-border">
      {faces.map((face) => (
        <Button
          key={face.value}
          type="button"
          variant="ghost"
          aria-pressed={view === face.value}
          onClick={() => setView(face.value)}
          className={cn(
            "h-11 min-h-11 rounded-none px-2 text-xs font-semibold shadow-none hover:bg-transparent",
            view === face.value
              ? "bg-foreground text-background hover:bg-foreground/90"
              : "bg-background text-muted-foreground hover:text-foreground",
          )}
        >
          {face.label}
        </Button>
      ))}
    </div>
  );
}
