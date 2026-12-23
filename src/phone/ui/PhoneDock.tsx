import { Package, Settings, ShoppingCart } from "lucide-react";
import { Link, useLocation } from "~/services/route/react";
import { cn } from "~/lib/utils";

const PRIMARY = [
  { label: "Toko", path: "/pos", icon: ShoppingCart },
  { label: "Produk", path: "/products", icon: Package },
  { label: "Pengaturan", path: "/setting", icon: Settings },
] as const;

function activeDock(path: string, pathname: string): boolean {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/pos") return clean === "/pos" || clean.startsWith("/pos/");
  if (path === "/products") return clean === "/products" || clean.startsWith("/products/");
  return clean === "/setting" || clean.startsWith("/setting/");
}

/**
 * Phone bottom dock: exactly Toko, Produk, Pengaturan.
 * 64px + safe-area, opaque surface, blue active item.
 */
export function PhoneDock() {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Navigasi utama"
      className="flex shrink-0 items-stretch border-t bg-background"
      style={{
        height: "calc(4rem + env(safe-area-inset-bottom))",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {PRIMARY.map((item) => {
        const Icon = item.icon;
        const active = activeDock(item.path, pathname);
        return (
          <Link
            key={item.path}
            to={item.path}
            behavior="root"
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] transition-colors",
              active ? "font-medium text-primary" : "text-muted-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-5" />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
