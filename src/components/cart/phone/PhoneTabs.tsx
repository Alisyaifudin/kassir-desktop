import { Layers, Plus, X } from "lucide-react";
import { Button } from "~/components/ui/button";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { cn } from "~/lib/utils";

export type PhoneTabItem = {
  id: string;
  title: string;
  active: boolean;
  meta: string;
  subtitle: string;
};

/** The phone tab bar: a 48px `+` and the active tab card that opens the sheet. */
export function PhoneCartTabsBar({
  count,
  title,
  loading = false,
  onOpenSheet,
  onCreate,
  compact = false,
}: {
  count: number;
  title: string;
  loading?: boolean;
  onOpenSheet: () => void;
  onCreate: () => void;
  compact?: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center">
      <Button
        type="button"
        aria-label="Draft baru"
        title="Draft baru"
        onClick={onCreate}
        className={cn(
          "shrink-0 rounded-none border border-foreground bg-foreground p-0 text-background hover:bg-foreground/90",
          compact ? "size-11" : "size-12",
        )}
      >
        <Plus className={compact ? "size-5" : "size-6"} />
      </Button>
      <button
        type="button"
        aria-label={`Tab transaksi (${count} tab)`}
        title="Tab transaksi"
        onClick={onOpenSheet}
        className={cn(
          "flex min-w-0 flex-1 items-center rounded-none border border-border bg-card text-left text-card-foreground transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          compact ? "min-h-11 gap-1.5 px-2 py-1.5" : "min-h-12 gap-2 px-3 py-2",
        )}
      >
        <Layers
          aria-hidden="true"
          className={cn("shrink-0 text-primary", compact ? "size-4" : "size-5")}
        />
        <span
          className={cn(
            "min-w-0 flex-1 truncate font-medium",
            compact ? "text-[13px]" : "text-sm",
            loading && "text-muted-foreground",
          )}
        >
          {loading ? "Memuat transaksi…" : title}
        </span>
        <span
          className={cn(
            "shrink-0 rounded-none bg-muted font-medium text-muted-foreground tabular-nums",
            compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
          )}
        >
          {loading ? "…" : `${count} tab`}
        </span>
        <X
          aria-hidden="true"
          className={cn("shrink-0 text-muted-foreground", compact ? "size-4" : "size-5")}
        />
      </button>
    </div>
  );
}

/** Bottom sheet listing the open tabs with their item counts, totals and delete. */
export function PhoneTabsSheet({
  open,
  onOpenChange,
  items,
  onSelect,
  onDelete,
  onCreate,
  compact = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: PhoneTabItem[];
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onCreate: () => void;
  compact?: boolean;
}) {
  return (
    <PhoneSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tab transaksi"
      description="Pilih transaksi yang terbuka atau buat tab baru."
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className={cn(
              "rounded-none border border-border",
              compact ? "h-10 min-h-10 text-xs" : "min-h-11",
            )}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            className={cn(
              "rounded-none border border-foreground bg-foreground text-background hover:bg-foreground/90",
              compact ? "h-10 min-h-10 text-xs" : "min-h-11",
            )}
            onClick={() => {
              onCreate();
              onOpenChange(false);
            }}
          >
            <Plus className="size-5" />
            Tab baru
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "flex items-center justify-between gap-2 rounded-none border border-border bg-card",
              compact ? "p-2" : "p-3",
              item.active && "border border-primary ring-1 ring-primary/25",
            )}
          >
            <button
              type="button"
              onClick={() => {
                onSelect(item.id);
                onOpenChange(false);
              }}
              className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-medium">{item.title}</span>
                {item.active ? (
                  <span className="shrink-0 rounded-none bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                    Aktif
                  </span>
                ) : null}
              </span>
              <span className="truncate text-xs text-muted-foreground tabular-nums">
                {item.meta}
              </span>
              <span className="truncate text-xs text-muted-foreground">{item.subtitle}</span>
            </button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className={cn(
                "shrink-0 rounded-none border border-border",
                compact ? "size-9" : "size-11",
              )}
              aria-label={`Hapus ${item.title}`}
              title="Tutup tab"
              onClick={() => onDelete(item.id)}
            >
              <X className="size-5" />
            </Button>
          </div>
        ))}
        <p className="py-2 text-center text-xs text-muted-foreground">
          Setiap tab punya keranjang dan pembayaran sendiri.
        </p>
      </div>
    </PhoneSheet>
  );
}
