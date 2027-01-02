import { cn } from "~/lib/utils";
import { useCan } from "~/hooks/use-user";
import { Show } from "~/components/Show";
import { Kbd } from "~/components/ui/kdb";
import { useShortcut, showShortcut } from "./use-shortcut";
import { NavLink, useLocation } from "~/services/route/react";

interface TopNavLinkProps {
  path: string;
  label: string;
  alt: string;
  root?: boolean;
}

function TopNavLink({ path, label, alt, root = false }: TopNavLinkProps) {
  const { pathname } = useLocation();
  const show = useShortcut();
  const isActive = root
    ? pathname.startsWith(path)
    : pathname === path || pathname.startsWith(`${path}/`);

  return (
    <div className="relative flex items-end h-full">
      <Kbd className={cn("absolute -top-1 -left-1 z-30", { hidden: !show })}>{alt}</Kbd>
      <NavLink
        to={path}
        onClick={() => {
          showShortcut(false);
        }}
        className={cn(
          "px-4 h-10 font-bold transition-all flex items-center justify-center text-base",
          "rounded-t-2xl border-x border-t border-transparent relative",
          isActive
            ? "bg-white dark:bg-black text-primary border-black/10 -mb-[1px] z-10"
            : "text-primary/70 hover:bg-sky-400/30 hover:text-primary",
        )}
      >
        {label}
      </NavLink>
    </div>
  );
}

export function TopNavList() {
  const can = useCan();

  return (
    <div className="hidden md:flex items-end gap-1 h-full pt-2">
      <Show when={can("pos.sell")}>
        <TopNavLink path="/pos" label="Toko" alt="alt+0" root />
      </Show>
      <Show when={can("restock.manage")}>
        <TopNavLink path="/restock" label="Stok" alt="alt+1" />
      </Show>
      <Show when={can("product.view")}>
        <TopNavLink path="/products" label="Produk" alt="alt+2" />
      </Show>
      <Show when={can("record.view")}>
        <TopNavLink path="/records" label="Riwayat" alt="alt+3" />
      </Show>
      <Show when={can("money.view")}>
        <TopNavLink path="/money" label="Uang" alt="alt+4" />
      </Show>
    </div>
  );
}
