import { useScrollOffset } from "~/hooks/use-scroll-offset";
import { cn } from "~/lib/utils";
import { pageData } from "./data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { NotFound } from "~/components/NotFound";
import { Detail } from "./z-Detail";
import { Receipt } from "./z-Receipt";
import { ItemErrorFallback } from "./z-Error";
import { Loading } from "./z-Loading";
import { useTab } from "./use-tab";

/** The receipt's own box. The ledger's place is kept by `Ledger` itself. */
const RECEIPT = "receipt";

/**
 * A record's two faces: the receipt it prints, and the ledger it came from.
 *
 * The strip is static — two labels from the route — so it is clickable while the
 * record loads. Only the faces wait, and both read the same key.
 */
export function Views({ busy }: { busy: boolean }) {
  const [tab, setTab] = useTab();
  // The receipt scrolls in this pane, and it keeps one place for every record — the
  // same rule the ledger follows, not one position per record.
  const receiptRef = useScrollOffset("ledger", RECEIPT);
  // Both faces fade together while the record re-reads, so the stale one is not
  // the one you act on.
  const stale = busy && "opacity-50 pointer-events-none";

  return (
    <Tabs
      value={tab}
      onValueChange={setTab}
      aria-busy={busy}
      className="flex flex-col gap-2 h-full overflow-hidden"
    >
      <div className="flex justify-between items-center gap-2 shrink-0">
        <TabsList className="h-fit">
          <TabsTrigger className="text-base" value="detail">
            Detail
          </TabsTrigger>
          <TabsTrigger className="text-base" value="receipt">
            Resi
          </TabsTrigger>
        </TabsList>
      </div>
      {/* Radix mounts only the active tab, so the receipt's own reads (shop
          identity, contacts) happen when someone looks at it, not on every open.
          The ledger manages its own scroll now — it has a band above and a shelf
          below that must not move — so this pane clips instead of scrolling. */}
      <TabsContent
        value="detail"
        className={cn("flex-1 min-h-0 overflow-hidden transition-opacity", stale)}
      >
        <pageData.Gate
          keys={["record", "lines", "categories"]}
          pulse={<Loading />}
          error={(error) => <ItemErrorFallback error={error} />}
        >
          {({ record, lines, categories }) =>
            record === null ? (
              <NotFound />
            ) : (
              <Detail record={record} lines={lines} categories={categories} />
            )
          }
        </pageData.Gate>
      </TabsContent>
      <TabsContent
        ref={receiptRef}
        value="receipt"
        className={cn("flex-1 min-h-0 overflow-y-auto transition-opacity", stale)}
      >
        <pageData.Gate
          keys={["record", "lines", "categories"]}
          pulse={<Loading />}
          error={(error) => <ItemErrorFallback error={error} />}
        >
          {({ record, lines, categories }) =>
            record === null ? (
              <NotFound />
            ) : (
              <Receipt record={record} lines={lines} categories={categories} />
            )
          }
        </pageData.Gate>
      </TabsContent>
    </Tabs>
  );
}
