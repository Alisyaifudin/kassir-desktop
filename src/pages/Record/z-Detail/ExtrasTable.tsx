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
import { cn } from "~/lib/utils";
import type { RecordFull } from "~/services/record";
import type { LineClassification, ReportCategory } from "~/services/report";
import { extraAmount, extrasRunningTotals, rupiah } from "~/lib/record-money";

/**
 * Extras as their own table, mirroring the listings above it. The subtotal opens
 * as an unnumbered base row and each extra carries the running total it produces
 * in the last column, so the column ends on the record's total.
 */
export function ExtrasTable({
  record,
  parentClass,
  lines,
  categories,
}: {
  record: RecordFull;
  /** Forwarded to the shared Table's wrapper, e.g. to lift its scroll cap. */
  parentClass?: string;
  lines: readonly LineClassification[];
  categories: readonly ReportCategory[];
}) {
  const access = useLineAccess();
  const byLine = useMemo(() => linesById(lines), [lines]);
  const running = extrasRunningTotals(record);
  const visible = record.extras
    .map((extra, index) => ({ extra, index, running: running[index] ?? record.subTotal }))
    .filter(({ extra }) => canViewLine(extra.id, byLine, categories, access));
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
      <Table className="text-base" parentClass={parentClass}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[57px] font-normal">No</TableHead>
          <TableHead className="font-normal">Nama</TableHead>
          <TableHead className={cn("text-end w-[340px] font-normal")}>
            Nilai
          </TableHead>
          <TableHead className={cn("text-end w-[250px] font-normal")}>
            Total
          </TableHead>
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
