import { useMemo } from "react";
import { ForEach } from "~/components/ForEach";
import { useLineAccess } from "~/hooks/use-line-access";
import { canViewLine, linesById } from "~/lib/record-lines";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { extraAmount, extrasRunningTotals, rupiah } from "~/lib/record-money";
import type { RecordFull } from "~/services/record";
import type { LineClassification } from "~/services/report";
import type { Categories } from "./data";
import { KategoriCell } from "./z-KategoriCell";

/**
 * The record's charges, in the record page's own layout: the subtotal opens as an
 * unnumbered base row and each extra carries the running total it produces, so the
 * column lands on the record's total.
 *
 * This is the table that needs a human. Incoming goods default to Jual and
 * outgoing goods to Beli, but a charge is whatever the shop decided to call it —
 * `Ongkir` is the classic case, where the money was charged *and* paid out
 * separately (see REPORT.md §7) — so `KategoriCell` is the row's real content.
 *
 * The subtotal row has no category because it is the goods, already classified
 * line by line above.
 */
export function KategoriExtras({
  record,
  byLine,
  categories,
}: {
  record: RecordFull;
  byLine: Map<string, LineClassification>;
  categories: Categories;
}) {
  const access = useLineAccess();
  const lineMap = useMemo(() => linesById([...byLine.values()]), [byLine]);
  const running = extrasRunningTotals(record);
  const visible = record.extras
    .map((extra, index) => ({ extra, index, running: running[index] ?? record.total }))
    .filter(({ extra }) => canViewLine(extra.id, lineMap, categories, access));
  const hidden = record.extras.length - visible.length;

  if (visible.length === 0) {
    return hidden === 0 ? null : (
      <p className="px-1 text-sm text-muted-foreground">
        {hidden} baris disembunyikan
      </p>
    );
  }

  return (
    <>
    <Table className="text-base" parentClass="max-h-none overflow-visible">
      <TableHeader>
        <TableRow>
          <TableHead className="w-[40px] font-normal">No</TableHead>
          <TableHead className="font-normal">Nama</TableHead>
          <TableHead className="w-[170px] text-end font-normal">Nilai</TableHead>
          <TableHead className="w-[110px] text-end font-normal">Total</TableHead>
          <TableHead className="w-[168px] text-end font-normal">Kategori</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="border-b">
        <TableRow>
          <TableCell />
          <TableCell className="text-muted-foreground">Subtotal</TableCell>
          <TableCell />
          <TableCell className="text-end tabular-nums">
            {rupiah(record.subTotal, record.fix)}
          </TableCell>
          <TableCell />
        </TableRow>
        <ForEach items={visible}>
          {({ extra, index, running: rowRunning }) => (
            <TableRow key={extra.id}>
              <TableCell>{index + 1}</TableCell>
              <TableCell>{extra.name}</TableCell>
              <TableCell className="text-end tabular-nums">
                {extraAmount(extra, record.fix)}
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {rupiah(rowRunning, record.fix)}
              </TableCell>
              <TableCell>
                <div className="flex justify-end">
                  <KategoriCell
                    recordId={record.id}
                    recordRev={record.updatedAt}
                    source="extra"
                    lineId={extra.id}
                    category={byLine.get(extra.id)}
                    categories={categories}
                  />
                </div>
              </TableCell>
            </TableRow>
          )}
        </ForEach>
      </TableBody>
      </Table>
      {hidden > 0 ? (
        <p className="px-1 pt-1 text-sm text-muted-foreground">
          {hidden} baris disembunyikan
        </p>
      ) : null}
    </>
  );
}
