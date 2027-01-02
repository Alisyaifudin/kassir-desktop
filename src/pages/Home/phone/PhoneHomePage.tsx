import { useMemo, type ComponentProps } from "react";
import { Stream } from "effect";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgePercent,
  BarChart3,
  CreditCard,
  FilePlus2,
  FileText,
  HandCoins,
  History,
  Package,
  PackageOpen,
  PackagePlus,
  Phone,
  Plus,
  ReceiptText,
  Settings,
  ShoppingCart,
  Tags,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "~/services/route/react";
import { Button } from "~/components/ui/button";
import { SkeletonText } from "~/components/ui/skeleton";
import { Show } from "~/components/Show";
import { useDayStart } from "~/hooks/use-day-start";
import { useCan, useUser } from "~/hooks/use-user";
import type { PermissionCode } from "~/lib/permissions";
import { formatDate, getDayName } from "~/lib/date";
import { capitalize } from "~/lib/utils";
import { pageData } from "../data";
import { daySources } from "../day";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";

type ProviderSources = ComponentProps<typeof pageData.Provider>["sources"];

export default function PhoneHomePage() {
  const dayStart = useDayStart();
  const can = useCan();
  const canViewRecords = can("record.view");
  const sources = useMemo(() => {
    if (!canViewRecords) {
      return { today: Stream.empty, yesterday: Stream.empty } as unknown as ProviderSources;
    }
    const { today, yesterday } = daySources(dayStart);
    return { today, yesterday } as unknown as ProviderSources;
  }, [dayStart, canViewRecords]);

  return (
    <pageData.Provider sources={sources} deps={[dayStart]}>
      <main className="min-h-full w-full overflow-x-hidden bg-background pb-[calc(5rem+env(safe-area-inset-bottom))]">
        <div className="flex w-full flex-col gap-3 py-3">
          <div className="px-3">
            <PhoneHeader dayStart={dayStart} />
          </div>
          {canViewRecords ? (
            <section
              aria-label="Ringkasan hari ini"
              className="grid w-full grid-cols-2 divide-x divide-border border-y border-border bg-card"
            >
              <PhoneTodayStat mode="incoming" label="Masuk hari ini" icon={ArrowDownLeft} />
              <PhoneTodayStat mode="outcoming" label="Keluar hari ini" icon={ArrowUpRight} />
            </section>
          ) : null}
          <div className="px-3">
            <PhoneMenu />
          </div>
        </div>
      </main>
    </pageData.Provider>
  );
}

function PhoneHeader({ dayStart }: { dayStart: number }) {
  const user = useUser();
  const can = useCan();
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <p className="text-base leading-tight font-semibold tracking-tight break-words">
          Selamat datang, {capitalize(user.name)}
        </p>
        <p className="text-[11px] leading-tight text-muted-foreground">
          {getDayName(dayStart)}, {formatDate(dayStart, "long")}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 empty:hidden">
        <Show when={can("restock.manage")}>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 rounded-none border border-border px-2 text-xs"
          >
            <Link to="/restock" behavior="root">
              <PackagePlus aria-hidden="true" className="size-4 shrink-0" />
              Catat pembelian
            </Link>
          </Button>
        </Show>
        <Show when={can("pos.sell")}>
          <Button
            asChild
            className="h-11 min-h-11 rounded-none border border-active bg-active px-2 text-xs text-active-foreground hover:bg-active/90"
          >
            <Link to="/pos" behavior="root">
              <Plus aria-hidden="true" className="size-4 shrink-0" />
              Transaksi Baru
            </Link>
          </Button>
        </Show>
      </div>
    </header>
  );
}

function PhoneCellHead({ label, icon: Icon }: { label: string; icon: LucideIcon }) {
  return (
    <span className="flex min-w-0 items-center gap-1 text-[9px] leading-none text-muted-foreground">
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      <span className="whitespace-nowrap">{label}</span>
    </span>
  );
}

function PhoneTodayStat({
  mode,
  label,
  icon,
}: {
  mode: "incoming" | "outcoming";
  label: string;
  icon: LucideIcon;
}) {
  const frame = pageData.useFrame(["today", "yesterday"]);
  return (
    <div
      className="flex min-w-0 flex-col gap-1 px-2 py-1.5"
      aria-busy={frame.status === "pending" || undefined}
    >
      <PhoneCellHead label={label} icon={icon} />
      <Show
        value={frame.error}
        fallback={
          <>
            <span className="flex min-w-0 items-baseline text-[13px] leading-tight font-semibold tabular-nums">
              <span className="shrink-0">Rp</span>
              <pageData.Gate
                keys={["today"]}
                delay={0}
                pulse={<SkeletonText className="inline-block h-[0.8em] w-12 align-middle" />}
                error={null}
              >
                {({ today }) => (
                  <span className="whitespace-nowrap">
                    {today[mode].total.toLocaleString("id-ID")}
                  </span>
                )}
              </pageData.Gate>
            </span>
            <span className="whitespace-nowrap text-[10px] leading-tight text-muted-foreground">
              <pageData.Gate
                keys={["today"]}
                delay={0}
                pulse={<SkeletonText className="inline-block w-4" />}
                error={null}
              >
                {({ today }) => <span className="tabular-nums">{today[mode].count}</span>}
              </pageData.Gate>{" "}
              transaksi
            </span>
          </>
        }
      >
        {(error) => (
          <PhoneHomeError
            title="Gagal memuat ringkasan"
            error={error}
            keys={["today", "yesterday"]}
          />
        )}
      </Show>
    </div>
  );
}

function PhoneHomeError({
  title,
  error,
  keys,
}: {
  title: string;
  error: { message: string };
  keys: ("today" | "yesterday")[];
}) {
  const refresh = pageData.useRefresh();
  return (
    <PhoneErrorState
      title={title}
      description="Coba muat ulang data."
      detail={error.message}
      onRetry={() => refresh(...keys)}
    />
  );
}

type Destination = {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  permission?: PermissionCode;
  group: "Transaksi" | "Katalog" | "Laporan & Uang" | "Data" | "Sistem";
};

const DESTINATIONS: Destination[] = [
  { label: "Toko", path: "/pos", permission: "pos.sell", icon: ShoppingCart, description: "Jual ke pelanggan", group: "Transaksi" },
  { label: "Stok", path: "/restock", permission: "restock.manage", icon: PackagePlus, description: "Catat pembelian", group: "Transaksi" },
  { label: "Transaksi", path: "/transaction", permission: "transaction.manage", icon: FilePlus2, description: "Catat transaksi manual", group: "Transaksi" },
  { label: "Riwayat", path: "/records", permission: "record.view", icon: History, description: "Transaksi tercatat", group: "Transaksi" },
  { label: "Produk", path: "/products", permission: "product.view", icon: Package, description: "Katalog barang", group: "Katalog" },
  { label: "Kategori", path: "/categories", permission: "product.category.manage", icon: Tags, description: "Kelompok produk", group: "Katalog" },
  { label: "Kombo", path: "/combos", permission: "combo.manage", icon: PackageOpen, description: "Paket hemat", group: "Katalog" },
  { label: "Biaya Lainnya", path: "/extras", permission: "extra.view", icon: BadgePercent, description: "Biaya dan potongan", group: "Katalog" },
  { label: "Laporan", path: "/report", permission: "report.view", icon: FileText, description: "Sankey dan laporan", group: "Laporan & Uang" },
  { label: "Uang", path: "/money", permission: "money.view", icon: Wallet, description: "Kantong dan kas", group: "Laporan & Uang" },
  { label: "Analisis", path: "/analytics", permission: "analytics.view", icon: BarChart3, description: "Grafik penjualan", group: "Laporan & Uang" },
  { label: "Utang", path: "/debt", permission: "debt.view", icon: HandCoins, description: "Utang pelanggan", group: "Laporan & Uang" },
  { label: "Pelanggan", path: "/customer", permission: "customer.manage", icon: ReceiptText, description: "Daftar pelanggan", group: "Data" },
  { label: "Kasir", path: "/cashier", permission: "user.manage", icon: Users, description: "Akun dan peran", group: "Data" },
  { label: "Metode", path: "/method", permission: "method.manage", icon: CreditCard, description: "Metode pembayaran", group: "Data" },
  { label: "Kontak", path: "/social", permission: "social.manage", icon: Phone, description: "Kontak toko", group: "Data" },
  { label: "Pengaturan", path: "/setting", icon: Settings, description: "Akun dan tampilan", group: "Sistem" },
];

const GROUP_ORDER: Destination["group"][] = [
  "Transaksi",
  "Katalog",
  "Laporan & Uang",
  "Data",
  "Sistem",
];

function PhoneMenu() {
  const can = useCan();
  const items = DESTINATIONS.filter(
    (item) => item.permission === undefined || can(item.permission),
  );
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Menu</h2>
      {GROUP_ORDER.map((group) => {
        const groupItems = items.filter((item) => item.group === group);
        if (groupItems.length === 0) return null;
        return (
          <div key={group} className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">{group}</h3>
            <ul className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card">
              {groupItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.path}>
                    <Link
                      to={item.path}
                      behavior="root"
                      className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon aria-hidden="true" className="size-4" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">{item.label}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.description}
                        </span>
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground">
                        ›
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
