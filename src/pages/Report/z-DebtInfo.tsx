import { HandCoins } from "lucide-react";
import { pageData } from "./data";

/**
 * A one-line note above the report: how much of this period is still on credit
 * and therefore deliberately left out of every figure and the Sankey.
 */
export function DebtInfo() {
  return (
    <pageData.Gate keys={["report"]} pulse={null} delay={0} error={() => null}>
      {({ report }) => {
        const { debt } = report.totals;
        return (
          <p className="flex shrink-0 items-center gap-1.5 px-1 text-xs text-muted-foreground">
            <HandCoins className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Utang belum lunas periode ini:{" "}
              <span className="font-semibold text-amber-700 tabular-nums dark:text-amber-300">
                Rp{debt.total.toLocaleString("id-ID")}
              </span>
              {debt.count > 0
                ? ` · ${debt.count} rekaman kredit dikecualikan dari laporan.`
                : ""}
            </span>
          </p>
        );
      }}
    </pageData.Gate>
  );
}
