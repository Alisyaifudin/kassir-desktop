import { Either } from "effect";
import { toast } from "sonner";
import { useMutation } from "~/components/Loader";
import { rangeOf } from "~/services/report/period";
import { startDay } from "./data";

/**
 * Runs the report's automatic classification again for the day being viewed.
 *
 * `startDay` is the same write `Buat laporan` performs: it fills every goods line
 * whose category is still missing (sale → Jual, purchase → Beli) and the `dual`
 * charge's `abaikan`, then leaves everything the operator already decided alone.
 * Re-running it is how records that arrived after the report was opened get their
 * default categories, without touching manual classifications.
 */
export function useAutoClassify(time: number) {
  const { start, end } = rangeOf("day", time);
  const { pending, mutate } = useMutation(() => startDay(start, end));

  async function run(): Promise<void> {
    const result = await mutate(undefined);
    if (Either.isLeft(result)) toast.error(result.left.message);
  }

  return { pending, run };
}
