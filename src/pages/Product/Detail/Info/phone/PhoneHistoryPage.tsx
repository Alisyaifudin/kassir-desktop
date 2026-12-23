import { useState } from "react";
import { Pencil } from "lucide-react";
import { NotFound } from "~/components/NotFound";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";
import { formatDate, formatTime } from "~/lib/date";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { Link, useLocation } from "~/services/route/react";
import { pageData } from "../../data";
import { useId } from "../../use-id";
import { type HistoryMode, useHistory } from "../History/use-history";

const MODES: { id: HistoryMode; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "in", label: "Masuk" },
  { id: "out", label: "Keluar" },
];

export function PhoneHistoryPage() {
  const id = useId();
  return (
    <pageData.Gate
      keys={["products"]}
      delay={0}
      pulse={<PhoneHistoryLoading />}
      error={(error) => (
        <PhoneErrorState
          title="Riwayat gagal dimuat"
          description="Riwayat stok produk belum bisa dibaca. Coba lagi sebentar."
          detail={error.message}
        />
      )}
    >
      {({ products }) => {
        const product = products.find((item) => item.id === id);
        if (product === undefined) return <NotFound />;
        return (
          <HistoryBody
            productId={product.id}
            revision={product.updatedAt}
            finalStock={product.stock}
          />
        );
      }}
    </pageData.Gate>
  );
}

function HistoryBody({
  productId,
  revision,
  finalStock,
}: {
  productId: string;
  revision: number;
  finalStock: number;
}) {
  const [mode, setMode] = useState<HistoryMode>("all");
  const { events, loading, error, done, loadMore } = useHistory(productId, revision, mode);
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, `product:${productId}:history`));
  const modeLabel = mode === "in" ? "masuk" : mode === "out" ? "keluar" : "dipilih";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-3 py-3">
          <div
            role="group"
            aria-label="Saring riwayat stok"
            className="grid grid-cols-3 divide-x divide-border border border-border"
          >
            {MODES.map((item) => {
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(item.id)}
                  className={cn(
                    "min-h-11 min-w-0 px-2 text-xs font-medium transition-colors",
                    active
                      ? "bg-foreground text-background"
                      : "bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {error === null ? null : <TextError className="px-3 pb-2">{error}</TextError>}

        {events.length > 0 ? (
          <ul className="flex flex-col border-t border-border">
            {events.map((event) => {
              const meta = [eventDetail(event), event.note]
                .filter((part) => part !== "")
                .join(" · ");
              return (
                <li
                  key={event.id}
                  className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs tabular-nums text-foreground">
                      {formatDate(event.createdAt, "long")} {formatTime(event.createdAt)}
                    </span>
                    {meta === "" ? null : (
                      <span className="truncate text-[11px] text-muted-foreground">{meta}</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={cn(
                        "text-sm font-medium tabular-nums",
                        event.value > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : event.value < 0
                            ? "text-destructive"
                            : "text-muted-foreground",
                      )}
                    >
                      {event.value > 0 ? "+" : ""}
                      {event.value.toLocaleString("id-ID")}
                    </span>
                    {event.recordId === null ? null : (
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 rounded-none"
                      >
                        <Link
                          to={`/records/${event.recordId}`}
                          behavior="push"
                          title="Buka catatan"
                          aria-label="Buka catatan"
                        >
                          <Pencil className="size-4" />
                        </Link>
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : loading ? (
          <HistorySkeleton />
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            Belum ada pergerakan stok.
          </p>
        )}

        {!done ? (
          <div className="px-3 pt-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full rounded-none border border-border text-sm"
              onClick={loadMore}
              disabled={loading}
            >
              Muat lebih banyak
            </Button>
          </div>
        ) : null}

        <p className="px-3 pt-2 pb-3 text-[11px] text-muted-foreground">
          Menampilkan {events.length} pergerakan {modeLabel} · Stok akhir:{" "}
          <span className="font-medium text-foreground tabular-nums">
            {finalStock.toLocaleString("id-ID")}
          </span>
        </p>
      </div>
    </div>
  );
}

function PhoneHistoryLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat riwayat" className="flex flex-col">
      <div className="px-3 py-3">
        <Skeleton className="h-11 w-full rounded-none" />
      </div>
      <HistorySkeleton />
    </div>
  );
}

function HistorySkeleton() {
  return (
    <ul
      className="flex flex-col border-t border-border"
      aria-busy="true"
      aria-label="Memuat riwayat"
    >
      {Array.from({ length: 4 }).map((_, index) => (
        <li
          key={index}
          className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <Skeleton className="h-3 w-36 rounded-none" />
            <Skeleton className="h-3 w-24 rounded-none" />
          </div>
          <Skeleton className="h-4 w-10 rounded-none" />
        </li>
      ))}
    </ul>
  );
}

function eventDetail(event: { value: number; capital: number; price: number | null }): string {
  if (event.value >= 0) return `Modal ${event.capital.toLocaleString("id-ID")}`;
  return event.price === null ? "" : `Harga ${event.price.toLocaleString("id-ID")}`;
}
