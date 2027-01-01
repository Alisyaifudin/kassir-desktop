import { METHOD_NAMES } from "~/lib/constants";
import type { RecordMethod } from "~/services/record";

/** The customer-facing line: `Tunai`, or `QRIS Mandiri` for a named method. */
export function publicMethodLabel(
  method: Pick<RecordMethod, "kind" | "publicName">,
): string {
  const name = method.publicName?.trim() ?? "";
  return name === "" ? METHOD_NAMES[method.kind] : `${METHOD_NAMES[method.kind]} ${name}`;
}
