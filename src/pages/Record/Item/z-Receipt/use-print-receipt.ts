import { useState } from "react";
import { Effect } from "effect";
import type { RecordFull } from "~/services/record";
import { log } from "~/lib/log";
import { rupiah } from "~/lib/record-money";
import { service } from "~/services";
import { programPrintReceipt } from "./program-print-receipt";

export function usePrintReceipt(record: RecordFull) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function print() {
    setLoading(true);
    try {
      const outcome = await Effect.runPromise(programPrintReceipt(record));
      setError(outcome.ok ? null : outcome.message);
      if (outcome.ok) {
        // Printing from the record screen is a reprint of a stored sale; the
        // initial print at checkout happens in the cart and is not logged.
        const kind = record.mode === "incoming" ? "Penjualan" : "Pembelian";
        const label = `${kind} ${rupiah(record.total, record.fix).replace(/^(-?)Rp/, "$1Rp ")}`;
        await Effect.runPromise(
          service.activity
            .record({
              action: "record.reprint",
              entity: "record",
              entityId: record.id,
              entityLabel: label,
              detail: { total: record.total, printedAt: Date.now() },
            })
            .pipe(
              Effect.catchAll((error) =>
                Effect.sync(() => log.error(`activity: gagal mencatat cetak ulang: ${error.message}`)),
              ),
            ),
        );
      }
    } catch (e) {
      // The program reports typed failures as a message; only a defect can land
      // here. Either way the button must leave its loading state.
      const message = e instanceof Error ? e.message : "Gagal mencetak struk";
      log.error(message);
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return { loading, error, print } as const;
}
