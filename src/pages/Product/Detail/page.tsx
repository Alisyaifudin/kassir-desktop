import { Outlet } from "react-router";
import { Link, useLocation, useParams } from "~/services/route/react";
import { pageData } from "./data";
import { useEscapeBack } from "./use-escape-back";
import { useCan } from "~/hooks/use-user";
import { cn } from "~/lib/utils";
import { service } from "~/services";
import { SkeletonText } from "~/components/ui/skeleton";
import { PublishToggle } from "./z-Publish";
import { ProductSyncButton } from "./z-Sync";
import { ProductErrorBoundary, ProductErrorFallback } from "../z-Error";

const TABS = [
  { id: "info", label: "Info", path: "" },
  { id: "image", label: "Gambar", path: "image" },
  { id: "performance", label: "Performa", path: "performance" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function activeTab(pathname: string, id: string): TabId {
  const rest = pathname.split(`/products/${id}`)[1]?.replace(/^\//, "") ?? "";
  if (rest.startsWith("image")) return "image";
  if (rest.startsWith("performance")) return "performance";
  return "info";
}

export default function Page() {
  return (
    <pageData.Provider sources={{ products: service.product.get.changesFull }}>
      <Content />
    </pageData.Provider>
  );
}

/**
 * The tab strip is static — its three labels come from the route, not the
 * product — so it is clickable before the row arrives. Only the product's name is
 * data in this header, and it pulses where it will land; the publish chip is drawn
 * with it, disabled, because an action needs something to act on but its frame
 * does not.
 */
function Content() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const can = useCan();
  // Esc is the way out of the screen: the app's own history, and `/products` only
  // for a detail with nothing behind it — a deep link, a relaunched webview.
  useEscapeBack();

  if (id === undefined) return null;

  const base = `/products/${id}`;
  const active = activeTab(pathname, id);

  return (
    <ProductErrorBoundary fallback={ProductErrorFallback}>
      <main className="mx-auto flex h-[calc(100vh-52px)] w-full flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            {/* The product row is the header's one read. Its four states are the
                gate's: waiting (the name pulses, the chip is drawn disabled),
                failed, missing, and found. */}
            <pageData.Gate
              keys={["products"]}
              delay={0}
              pulse={
                <>
                  <span className="flex min-w-0 items-center text-base font-semibold">
                    <SkeletonText className="w-40" />
                  </span>
                  {can("product.publish") ? <PublishToggle product={undefined} /> : null}
                </>
              }
              error={() => (
                <span className="flex min-w-0 items-center text-base font-semibold">
                  Gagal memuat produk
                </span>
              )}
            >
              {({ products }) => {
                const product = products.find((item) => item.id === id);
                if (product === undefined) {
                  return (
                    <span className="flex min-w-0 items-center text-base font-semibold">
                      Produk tidak ditemukan
                    </span>
                  );
                }
                return (
                  <>
                    <span className="flex min-w-0 items-center text-base font-semibold">
                      <span className="truncate">{product.name}</span>
                    </span>
                    {can("product.publish") || can("product.edit") ? (
                      <>
                        {/* The chip is chrome: it is here before the row is, disabled.
                            Only the word inside it — the published state — is a value. */}
                        {can("product.publish") ? <PublishToggle product={product} /> : null}
                        {can("product.edit") ? (
                          <ProductSyncButton productId={product.id} productName={product.name} />
                        ) : null}
                      </>
                    ) : null}
                  </>
                );
              }}
            </pageData.Gate>
          </div>
          <div className="inline-flex items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground">
            {TABS.map((tab) => (
              <Link
                key={tab.id}
                // A tab is the same screen rewritten, not a new one: `Back` leaves
                // the product instead of stepping through every tab looked at.
                behavior="replace"
                to={tab.path ? `${base}/${tab.path}` : base}
                className={cn(
                  "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-all",
                  active === tab.id && "bg-background text-foreground shadow",
                )}
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-hidden">
          <Outlet context={{ id }} />
        </div>
      </main>
    </ProductErrorBoundary>
  );
}
