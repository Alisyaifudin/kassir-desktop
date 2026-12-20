import { cn } from "~/lib/utils";
import { Link } from "~/services/route/react";
import { useShopName } from "./use-shop-name";
import { useSyncDot } from "./use-sync-dot";

/**
 * The shop's name, italicised beside the page title — the topbar's brand.
 *
 * It is the name from Setting > Toko (`info.owner`, the one the receipt prints),
 * not the old `info.name` field, so renaming the shop renames the brand without a
 * reload. The page title beside it stays the name of the screen.
 *
 * It is also the way home, and home is not a step: the brand is the start of the
 * app, so it collapses the stack to `/` instead of pushing another `/` onto
 * whatever detour the operator was on. `Back` after it has nothing to return to,
 * which is the point — Beranda is where the app begins.
 *
 * The live-sync dot sits beside the name, on the link's centre line: green while
 * the direct connection is up, red while it is not, and pulsing while a sync run
 * moves rows. The Sync screen owns the log and the failure toast links to it.
 */
export function Title() {
  const shopName = useShopName();
  const dot = useSyncDot();
  return (
    <div className="hidden md:block ml-4 border-l pl-4 border-black/20 min-w-0">
      {/* A shop can call itself anything; the brand truncates rather than pushing
          the navigation off the topbar. */}
      <Link
        title={dot.visible ? `${shopName} — ${dot.label}` : shopName}
        to="/"
        behavior="root"
        className="flex min-w-0 items-center gap-2 pr-2 text-2xl font-medium italic opacity-80"
      >
        <span className="min-w-0 truncate">{shopName}</span>
        {dot.visible ? (
          <span
            title={dot.label}
            aria-hidden="true"
            className="relative flex size-2 shrink-0 items-center justify-center"
          >
            {dot.pulsing ? (
              <span
                className={cn(
                  "absolute inset-0 animate-ping rounded-full motion-reduce:animate-none",
                  dot.connected ? "bg-emerald-500/60" : "bg-destructive/60",
                )}
              />
            ) : null}
            <span
              className={cn(
                "relative size-2 rounded-full",
                dot.connected ? "bg-emerald-500" : "bg-destructive",
              )}
            />
          </span>
        ) : null}
        {dot.visible ? <span className="sr-only"> — {dot.label}</span> : null}
      </Link>
    </div>
  );
}
