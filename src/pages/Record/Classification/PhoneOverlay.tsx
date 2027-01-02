import type { DayRecord } from "~/services/report";
import { PhoneErrorState } from "~/phone/ui/PhoneStates";
import { PhoneClassifier } from "./PhoneDetail";
import { pageData } from "./data";

/**
 * Full-screen phone classifier for the selected record, reading the shared
 * classification provider from `/records?view=classify`. Prev/next follows the
 * filtered left list (via visibleIds), matching desktop.
 */
export function PhoneClassifyOverlay({
  selected,
  visibleIds,
  onBack,
}: {
  selected: string;
  visibleIds: string[] | null;
  onBack: () => void;
}) {
  return (
    <pageData.Gate
      keys={["day", "categories"]}
      delay={0}
      pulse={null}
      error={(error) => (
        <PhoneErrorState
          title="Klasifikasi gagal dimuat"
          description="Data klasifikasi belum bisa dibaca. Coba lagi sebentar."
          detail={error.message}
        />
      )}
    >
      {({ day, categories }) => {
        const byId = new Map(day.records.map((record) => [record.id, record] as const));
        const records =
          visibleIds === null
            ? day.records
            : visibleIds
                .map((id) => byId.get(id))
                .filter((record): record is DayRecord => record !== undefined);
        return (
          <PhoneClassifier
            records={records}
            recordId={selected}
            categories={categories}
            onBack={onBack}
            onDone={onBack}
          />
        );
      }}
    </pageData.Gate>
  );
}
