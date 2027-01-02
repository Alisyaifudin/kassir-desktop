import { Outlet } from "react-router";
import { Either } from "effect";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/Spinner";
import { useMutation } from "~/components/Loader";
import { useSyncRun } from "~/components/sync/use-sync";
import { useCan } from "~/hooks/use-user";
import { cn } from "~/lib/utils";
import { Link, useLocation, useParams } from "~/services/route/react";
import { service } from "~/services";
import { isPublished, type Product, type ProductError } from "~/services/product";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { ProductErrorBoundary } from "../../z-Error";
import { pageData } from "../data";
import { PhoneSwitch } from "../../phone/ui";

const TABS = [
  { id: "info", label: "Info", path: "" },
  { id: "history", label: "Riwayat", path: "history" },
  { id: "image", label: "Gambar", path: "image" },
  { id: "performance", label: "Performa", path: "performance" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function activeTab(pathname: string, id: string): TabId {
  const rest = pathname.split(`/products/${id}`)[1]?.replace(/^\//, "") ?? "";
  if (rest.startsWith("history")) return "history";
  if (rest.startsWith("image")) return "image";
  if (rest.startsWith("performance")) return "performance";
  return "info";
}

function PhoneProductError({ error }: { error: ProductError }) {
  return (
    <PhoneErrorState
      title="Produk bermasalah"
      description="Detail produk belum bisa dibuka. Coba lagi."
      detail={error.message}
    />
  );
}

export function PhoneDetailPage() {
  return (
    <pageData.Provider sources={{ products: service.product.get.changesFull }}>
      <ProductErrorBoundary fallback={PhoneProductError}>
        <Content />
      </ProductErrorBoundary>
    </pageData.Provider>
  );
}

function Content() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const can = useCan();
  if (id === undefined) return null;

  const base = `/products/${id}`;
  const active = activeTab(pathname, id);

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-col border-b bg-background">
        <div className="flex flex-col gap-3 px-4 py-3">
        <pageData.Gate
          keys={["products"]}
          delay={0}
          pulse={
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Memuat produk">
              <Skeleton className="h-5 w-44 max-w-full rounded" />
              <Skeleton className="h-6 w-36 rounded-full" />
            </div>
          }
          error={() => (
            <span className="text-base font-semibold text-muted-foreground">
              Gagal memuat produk
            </span>
          )}
        >
          {({ products }) => {
            const product = products.find((item) => item.id === id);
            if (product === undefined) {
              return (
                <span className="text-base font-semibold text-muted-foreground">
                  Produk tidak ditemukan
                </span>
              );
            }
            return (
              <>
                <h2 className="break-words text-2xl font-semibold leading-snug">
                  {product.name}
                </h2>
                {can("product.publish") || can("product.edit") ? (
                  <div className="flex items-center justify-between gap-3">
                    {can("product.publish") ? <PhonePublishToggle product={product} /> : null}
                    {can("product.edit") ? (
                      <PhoneSyncButton productId={product.id} productName={product.name} />
                    ) : null}
                  </div>
                ) : null}
              </>
            );
          }}
        </pageData.Gate>
        </div>

        <nav
          aria-label="Bagian produk"
          className="grid w-full grid-cols-4 border-b border-border"
        >
          {TABS.map((tab, index) => {
            const isActive = active === tab.id;
            return (
              <Link
                key={tab.id}
                behavior="replace"
                to={tab.path ? `${base}/${tab.path}` : base}
                className={cn(
                  "relative -mb-px inline-flex min-h-11 items-center justify-center whitespace-nowrap border-b-[3px] px-1 text-xs leading-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isActive
                    ? "border-foreground font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
                aria-current={isActive ? "page" : undefined}
              >
                {tab.label}
                {index < TABS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 right-0 h-4 w-px -translate-y-1/2 bg-border"
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">
        <Outlet context={{ id }} />
      </div>
    </main>
  );
}

function PhonePublishToggle({ product }: { product: Product }) {
  const published = isPublished(product);
  const { pending, mutate } = useMutation((next: boolean) =>
    service.product.set.publish(product.id, next),
  );

  async function handleChange(next: boolean) {
    const result = await mutate(next);
    if (Either.isLeft(result)) {
      toast.error(result.left.message);
      return;
    }
    toast(
      next ? `"${product.name}" terbit di kasir` : `"${product.name}" disembunyikan dari kasir`,
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <PhoneSwitch
        checked={published}
        disabled={pending}
        onCheckedChange={(next) => void handleChange(next)}
        label={
          published ? "Sembunyikan produk dari kasir" : "Terbitkan produk ke kasir"
        }
      />
      <span className="text-sm font-medium text-foreground">
        {published ? "Terbit di kasir" : "Tidak terbit"}
      </span>
      <Spinner when={pending} />
    </div>
  );
}

function PhoneSyncButton({ productId, productName }: { productId: string; productName: string }) {
  const { running } = useSyncRun();
  const { pending, mutate } = useMutation((id: string) => service.sync.syncProduct(id));

  async function handleClick() {
    const result = await mutate(productId);
    if (Either.isLeft(result)) {
      toast.error(result.left.message);
      return;
    }
    const report = result.right;
    const parts = [`${report.pushed} diunggah`, `${report.pulled} diunduh`];
    if (report.imagesUp > 0) parts.push(`${report.imagesUp} gambar naik`);
    if (report.imagesDown > 0) parts.push(`${report.imagesDown} gambar turun`);
    toast(`"${productName}" tersinkron — ${parts.join(", ")}`);
  }

  const disabled = pending || running;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-11 shrink-0"
      aria-label="Sinkronkan produk"
      title={running ? "Sinkronisasi lain sedang berjalan" : "Sinkronkan produk"}
      disabled={disabled}
      onClick={() => void handleClick()}
    >
      <RefreshCw className={cn("size-5", pending && "animate-spin")} />
    </Button>
  );
}
