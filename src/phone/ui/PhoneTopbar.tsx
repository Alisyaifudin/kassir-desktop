import { ArrowLeft } from "lucide-react";
import { cn } from "~/lib/utils";
import { useBack, useLocation } from "~/services/route/react";
import { usePhoneBackOverride, usePhoneTitle } from "./PhoneTitle";

const EXACT_TITLES: Record<string, string> = {
  "/": "Beranda",
  "/pos": "Toko",
  "/restock": "Stok",
  "/transaction": "Transaksi",
  "/products": "Produk",
  "/products/new": "Produk",
  "/combos": "Kombo",
  "/combos/new": "Kombo",
  "/extras": "Biaya Lainnya",
  "/extras/new": "Biaya Lainnya",
  "/records": "Riwayat",
  "/records/search": "Riwayat",
  "/report": "Laporan",
  "/report/classification": "Klasifikasi",
  "/report/categories": "Kategori Laporan",
  "/money": "Uang",
  "/analytics": "Analisis",
  "/analytics/profit": "Analisis",
  "/analytics/products": "Analisis",
  "/analytics/time": "Analisis",
  "/analytics/payments": "Analisis",
  "/network": "Jaringan",
  "/debt": "Utang",
  "/cashier": "Kasir",
  "/customer": "Pelanggan",
  "/method": "Metode",
  "/social": "Kontak",
  "/categories": "Kategori",
  "/setting": "Pengaturan",
  "/setting/profile": "Profil",
  "/setting/shop": "Toko",
  "/setting/data": "Data",
  "/setting/image": "Gambar",
  "/setting/sync": "Sinkronisasi",
  "/setting/printer": "Printer",
  "/setting/policies": "Kebijakan",
};

function titleFor(pathname: string): string {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (EXACT_TITLES[clean] !== undefined) return EXACT_TITLES[clean];
  if (clean.startsWith("/records/")) return "Riwayat";
  if (clean.startsWith("/products/")) return "Produk";
  if (clean.startsWith("/combos/")) return "Kombo";
  if (clean.startsWith("/extras/")) return "Biaya Lainnya";
  if (clean.startsWith("/money/")) return "Uang";
  if (clean.startsWith("/setting/")) return "Pengaturan";
  return "Aplikasi Kasir";
}

export function PhoneTopbar() {
  const { pathname } = useLocation();
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isHome = clean === "/";
  const dynamicTitle = usePhoneTitle();
  const title = dynamicTitle ?? titleFor(pathname);
  const routeBack = useBack("/");
  const backOverride = usePhoneBackOverride();
  const back = backOverride ?? routeBack;

  return (
    <header className="shrink-0 bg-[#38B6E8] pt-[env(safe-area-inset-top)] text-slate-950 dark:bg-[#0E2A44] dark:text-white">
      <div className="flex h-14 items-center gap-1 px-2">
        {isHome ? null : (
          <button
            type="button"
            aria-label="Kembali"
            title="Kembali"
            onClick={back}
            className="flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
          >
            <ArrowLeft className="size-5" />
          </button>
        )}
        <h1
          className={cn(
            "min-w-0 truncate text-base font-semibold tracking-tight",
            isHome && "px-2",
          )}
        >
          {title}
        </h1>
      </div>
    </header>
  );
}
