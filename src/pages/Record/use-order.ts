import { useSearchParams } from "~/services/route/react";
import { z } from "zod";

export type Order = "score" | "total" | "time";

function getOrder(search: URLSearchParams): {
  order: Order;
  sort: "asc" | "desc";
} {
  const parsed = z
    .object({
      order: z.enum(["total", "time"]),
      sort: z.enum(["asc", "desc"]),
    })
    .safeParse({
      order: search.get("order"),
      sort: search.get("sort"),
    });
  if (!parsed.success) {
    // While searching, relevance is the default order — the same auto-score
    // rule the POS list uses — until the operator picks a column explicitly.
    if ((search.get("query") ?? "").trim() !== "") {
      return { order: "score", sort: "desc" };
    }
    return { order: "time", sort: "desc" };
  }
  return parsed.data;
}

/**
 * The sort column and direction, kept in the URL.
 *
 * The write **replaces** the history entry: clicking a column header must not
 * push a history entry, or Back would undo the sort before leaving the screen.
 */
export function useOrder() {
  const [search, setSearch] = useSearchParams();
  const order = getOrder(search);
  function setOrder(order: "total" | "time", sort: "asc" | "desc") {
    setSearch(
      (old) => {
        const search = new URLSearchParams(old);
        search.set("order", order);
        search.set("sort", sort);
        return search;
      },
      { replace: true },
    );
  }
  return [order, setOrder] as const;
}
