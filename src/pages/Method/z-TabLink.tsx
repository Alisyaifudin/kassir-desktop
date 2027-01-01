import { memo } from "react";
import { CreditCard, QrCode, Send, type LucideIcon } from "lucide-react";
import { useMethod } from "./use-method";
import { DEFAULTABLE_KINDS, METHOD_NAMES, type DefaultableKind } from "~/lib/constants";
import { cn } from "~/lib/utils";

const ICONS: Record<DefaultableKind, LucideIcon> = {
  transfer: Send,
  debit: CreditCard,
  qris: QrCode,
};

export const TabLink = memo(function TabLink() {
  const [method, setMethod] = useMethod();
  return (
    <div
      role="tablist"
      aria-label="Jenis metode pembayaran"
      className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border bg-muted/40 p-1"
    >
      {DEFAULTABLE_KINDS.map((m) => {
        const Icon = ICONS[m];
        const active = method === m;
        return (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => setMethod(m)}
            className={cn(
              "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              active
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <Icon className="size-5" />
            {METHOD_NAMES[m]}
          </button>
        );
      })}
    </div>
  );
});
