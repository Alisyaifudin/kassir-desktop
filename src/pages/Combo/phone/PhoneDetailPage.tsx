import { useMemo } from "react";
import { Package } from "lucide-react";
import { Link, useBack, useParams } from "~/services/route/react";
import { Button } from "~/components/ui/button";
import { PhoneEmptyState } from "~/phone/ui/PhoneStates";
import { pageData } from "../data";
import { comboSources } from "../sources";
import { PhoneComboForm } from "./PhoneComboForm";
import { PhoneComboLoading } from "./PhoneNewPage";

export function PhoneEditComboPage() {
  const sources = useMemo(() => comboSources(), []);
  const { id } = useParams();
  const back = useBack("/combos");

  if (id === undefined) return null;

  return (
    <pageData.Provider sources={sources}>
      <main className="flex h-full min-h-0 w-full flex-col overflow-hidden">
        <EditForm id={id} onDeleted={back} />
      </main>
    </pageData.Provider>
  );
}

function EditForm({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const combosStatus = pageData.useStatus("combos");
  const listingsStatus = pageData.useStatus("listings");
  const extrasStatus = pageData.useStatus("extras");
  const ready = [combosStatus, listingsStatus, extrasStatus].every(
    (status) => status === "ready" || status === "stale",
  );
  const loading = <PhoneComboLoading />;

  return (
    <pageData.Gate keys={["combos", "listings", "extras"]} delay={0} pulse={loading}>
      {({ combos, listings, extras }) => {
        if (!ready) return loading;
        const combo = combos.find((item) => item.id === id);
        if (combo === undefined) {
          return (
            <PhoneEmptyState
              icon={<Package className="size-6" />}
              title="Combo tidak ditemukan"
              description="Combo ini mungkin sudah dihapus atau tautannya tidak valid."
              action={
                <Button asChild variant="outline" className="mt-2 min-h-11">
                  <Link to="/combos" behavior="replace">
                    Kembali ke combo
                  </Link>
                </Button>
              }
            />
          );
        }
        return (
          <PhoneComboForm
            key={combo.id}
            combo={combo}
            listings={listings}
            extras={extras}
            onCreated={() => undefined}
            onDeleted={onDeleted}
          />
        );
      }}
    </pageData.Gate>
  );
}
