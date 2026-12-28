import { useStream } from "~/components/Loader";
import { service } from "~/services";
import type { Cashier } from "~/services/cashier";

/** Cashiers for the actor filter, kept live so a renamed/added cashier appears. */
export function useActivityCashiers(): Cashier[] {
  const res = useStream(service.cashier.get.changes, () => []);
  return res.type === "success" ? res.data : [];
}
