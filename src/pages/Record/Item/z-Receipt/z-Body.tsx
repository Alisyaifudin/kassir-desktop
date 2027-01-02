import { useMemo } from "react";
import { ForEach } from "~/components/ForEach";
import { useLineAccess } from "~/hooks/use-line-access";
import { canViewLine, linesById } from "~/lib/record-lines";
import { Show } from "~/components/Show";
import { TextError } from "~/components/TextError";
import type { Info } from "~/services/info";
import type { RecordFull } from "~/services/record";
import type { LineClassification, ReportCategory } from "~/services/report";
import type { Social } from "~/services/social";
import { usePrint } from "./use-print";
import { usePrintReceipt } from "./use-print-receipt";
import { Footer } from "./z-Footer";
import { Header } from "./z-Header";
import { Product } from "./z-Product";
import { Summary } from "./z-Summary";
import { Top } from "./z-Top";

export function Body({
  record,
  lines,
  categories,
  info,
  socials,
}: {
  record: RecordFull;
  lines: readonly LineClassification[];
  categories: readonly ReportCategory[];
  info: Info;
  socials: Social[];
}) {
  const access = useLineAccess();
  const byLine = useMemo(() => linesById(lines), [lines]);
  const visibleListings = record.listings.filter((listing) =>
    canViewLine(listing.id, byLine, categories, access),
  );
  const visibleExtras = record.extras.filter((extra) =>
    canViewLine(extra.id, byLine, categories, access),
  );
  const hidden =
    record.listings.length + record.extras.length - visibleListings.length - visibleExtras.length;
  const visibleRecord = { ...record, listings: visibleListings, extras: visibleExtras };
  const [printRef] = usePrint();
  const { loading, error, print } = usePrintReceipt(visibleRecord);
  if (record.listings.length === 0 && record.extras.length === 0) {
    return <TextError>Kosong</TextError>;
  }

  const headers = info.header === "" ? [] : info.header.split("\n");
  const footers = info.footer === "" ? [] : info.footer.split("\n");
  const totalQty = visibleListings.reduce((total, item) => total + item.qty, 0);

  return (
    <div className="flex flex-col gap-5 w-full max-w-[400px] mx-auto">
      <Top
        ref={printRef}
        record={visibleRecord}
        loading={loading}
        error={error}
        print={() => void print()}
      />
      <div className="border pt-5">
        <div id="print-container" className="flex flex-col gap-2 px-2 pb-5">
          <Header
            paidAt={record.date}
            address={info.address}
            cashier={record.cashier}
            headers={headers}
            owner={info.owner}
            showCashier={info.showCashier}
            recordId={record.id}
          />
          <hr className="h-1 bg-transparent border-t-2 border-dashed border-black" />
          {hidden > 0 ? (
            <p className="text-xs text-muted-foreground">{hidden} baris disembunyikan</p>
          ) : null}
          <Show when={visibleListings.length > 0}>
            <ForEach items={visibleListings}>
              {(item) => <Product key={item.id} product={item} fix={record.fix} />}
            </ForEach>
            <hr className="h-1 bg-transparent border-t-2 border-dashed border-black" />
          </Show>
          <Summary record={visibleRecord} />
          <Footer
            totalProductTypes={visibleListings.length}
            totalQty={totalQty}
            footers={footers}
            socials={socials}
            methods={record.isCredit ? [] : record.methods}
            customer={record.customer}
            supplier={record.supplier.name}
          />
        </div>
      </div>
    </div>
  );
}
