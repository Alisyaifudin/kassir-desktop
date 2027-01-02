import { useCan } from "~/hooks/use-user";
import type { LineAccess } from "~/lib/record-lines";

/** Which record lines the signed-in account may see. */
export function useLineAccess(): LineAccess {
  const can = useCan();
  return {
    basic: can("record.line.basic.view"),
    full: can("record.line.full.view"),
  };
}
