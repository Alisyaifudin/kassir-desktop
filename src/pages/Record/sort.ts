import type { Record as RecordModel } from "~/services/record";
import type { Order } from "./use-order";

/** Display order of the day list, shared by the list and the classifier walk. */
export function sortRecords(
  records: RecordModel[],
  order: Order,
  sort: "asc" | "desc",
): RecordModel[] {
  if (order === "score") return records;
  const sign = sort === "asc" ? 1 : -1;
  return [...records].sort((a, b) =>
    order === "time" ? sign * (a.date - b.date) : sign * (a.grandTotal - b.grandTotal),
  );
}
