import type { CSSProperties } from "react";
import {
  BadgePercent,
  FilePlus2,
  FileText,
  BarChart3,
  CreditCard,
  HandCoins,
  History,
  Package,
  PackageOpen,
  PackagePlus,
  Phone,
  ReceiptText,
  Settings,
  ShoppingCart,
  Tags,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "~/services/route/react";
import { useCan } from "~/hooks/use-user";
import type { PermissionCode } from "~/lib/permissions";
import { cn } from "~/lib/utils";

type Destination = {
  label: string;
  path: string;
  icon: LucideIcon;
  /** One plain sentence on what the screen is for, short enough for a tile. */
  description: string;
  /** The app-wide shortcut that already reaches this screen, when there is one. */
  alt?: string;
  permission?: PermissionCode;
  /**
   * Accent hue in oklch degrees. Every tile gets its own so the grid is
   * scannable by color alone; the lightness/chroma live in `.tone`
   * (global.css) so no tile shouts louder than another.
   */
  hue: number;
};

/**
 * Every screen, in the order the shop uses them: the sale first, the day's
 * record-keeping next, the catalogs after it, the admin-only setup last.
 *
 * Tiles, not a list of rows: each one is a real target with the app's own icon,
 * the name, one plain sentence on what the screen is for, and the key that
 * already goes there. They sit straight on the canvas — a card of cards reads as
 * nesting, and the tile is already the container.
 */
const DESTINATIONS: Destination[] = [
  {
    label: "Toko",
    path: "/pos",
    permission: "pos.sell",
    icon: ShoppingCart,
    alt: "alt+0",
    hue: 150,
    description: "Jual ke pelanggan",
  },
  {
    label: "Stok",
    path: "/restock",
    permission: "restock.manage",
    icon: PackagePlus,
    alt: "alt+1",
    hue: 200,
    description: "Catat pembelian",
  },
  {
    label: "Transaksi",
    path: "/transaction",
    permission: "transaction.manage",
    icon: FilePlus2,
    hue: 265,
    description: "Catat transaksi manual",
  },
  {
    label: "Produk",
    path: "/products",
    permission: "product.view",
    icon: Package,
    alt: "alt+2",
    hue: 115,
    description: "Katalog dan stok",
  },
  {
    label: "Kategori",
    path: "/categories",
    permission: "product.category.manage",
    icon: Tags,
    hue: 160,
    description: "Kelompok produk",
  },
  {
    label: "Kombo",
    path: "/combos",
    permission: "combo.manage",
    icon: PackageOpen,
    hue: 185,
    description: "Paket produk dan tambahan",
  },
  {
    label: "Biaya Lainnya",
    path: "/extras",
    permission: "extra.view",
    icon: BadgePercent,
    hue: 345,
    description: "Biaya dan potongan",
  },
  {
    label: "Riwayat",
    path: "/records",
    permission: "record.view",
    icon: History,
    alt: "alt+3",
    hue: 300,
    description: "Transaksi tercatat",
  },
  {
    // The owner's once-a-day job, not a tab the till moves between — which is why
    // it lives here and carries no shortcut.
    label: "Laporan",
    path: "/report",
    permission: "report.view",
    icon: FileText,
    hue: 35,
    description: "Sankey dan laporan",
  },
  {
    label: "Uang",
    path: "/money",
    permission: "money.view",
    icon: Wallet,
    alt: "alt+4",
    hue: 75,
    description: "Kantong dan kas",
  },
  {
    label: "Analisis",
    path: "/analytics",
    permission: "analytics.view",
    icon: BarChart3,
    hue: 225,
    description: "Grafik penjualan",
  },
  { label: "Utang", path: "/debt",
    permission: "debt.view", icon: HandCoins, hue: 15, description: "Utang pelanggan" },
  {
    label: "Pelanggan",
    path: "/customer",
    permission: "customer.manage",
    icon: ReceiptText,
    hue: 50,
    description: "Daftar pelanggan",
  },
  {
    label: "Kasir",
    path: "/cashier",
    permission: "user.manage",
    icon: Users,
    hue: 320,
    description: "Akun dan peran",
  },
  {
    label: "Metode",
    path: "/method",
    permission: "method.manage",
    icon: CreditCard,
    hue: 175,
    description: "Metode pembayaran",
  },
  {
    label: "Kontak",
    path: "/social",
    permission: "social.manage",
    icon: Phone,
    hue: 290,
    description: "Kontak toko",
  },
  {
    label: "Pengaturan",
    path: "/setting",
    icon: Settings,
    alt: "alt+5",
    hue: 255,
    description: "Akun dan tampilan",
  },
];

export function Menu() {
  const can = useCan();
  const items = DESTINATIONS.filter(
    (item) => item.permission === undefined || can(item.permission),
  );

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Menu</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {items.map((item) => {
          const meta = item.alt ?? null;
          return (
            <li key={item.path}>
              <Link
                // Every tile is a section: it hangs off Beranda, so `Back` from
                // one returns here rather than to the tile before it.
                behavior="root"
                to={item.path}
                className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-2.5 transition-colors sm:p-4 hover:border-active/50 hover:bg-active/5 focus-visible:ring-2 focus-visible:ring-active focus-visible:outline-none"
              >
                <span className="flex w-full items-start justify-between gap-2">
                  <span
                    className="tone flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--tone-faint)] text-[var(--tone)] ring-1 ring-[var(--tone)]/40"
                    style={{ "--tone-hue": item.hue } as CSSProperties}
                  >
                    <item.icon aria-hidden="true" className="size-5" />
                  </span>
                  {meta === null ? null : (
                    <span
                      className={cn(
                        "text-sm text-muted-foreground",
                        item.alt === undefined ? undefined : "tabular-nums",
                      )}
                    >
                      {meta}
                    </span>
                  )}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{item.label}</span>
                  <span className="text-sm text-muted-foreground">{item.description}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
