import { useMemo } from "react";
import { useNavigate } from "~/services/route/react";
import { Skeleton } from "~/components/ui/skeleton";
import { pageData } from "../data";
import { comboSources } from "../sources";
import { PhoneComboForm } from "./PhoneComboForm";

export function PhoneNewComboPage() {
  const sources = useMemo(() => comboSources(), []);
  const navigate = useNavigate();

  return (
    <pageData.Provider sources={sources}>
      <main className="flex h-full min-h-0 w-full flex-col overflow-hidden">
        <h1 className="sr-only">Combo baru</h1>
        <CreateForm onCreated={(id) => navigate(`/combos/${id}`, { behavior: "replace" })} />
      </main>
    </pageData.Provider>
  );
}

function CreateForm({ onCreated }: { onCreated: (id: string) => void }) {
  const listingsStatus = pageData.useStatus("listings");
  const extrasStatus = pageData.useStatus("extras");
  const ready = [listingsStatus, extrasStatus].every(
    (status) => status === "ready" || status === "stale",
  );
  const loading = <PhoneComboLoading />;

  return (
    <pageData.Gate keys={["listings", "extras"]} delay={0} pulse={loading}>
      {({ listings, extras }) =>
        ready ? (
          <PhoneComboForm listings={listings} extras={extras} onCreated={onCreated} />
        ) : (
          loading
        )
      }
    </pageData.Gate>
  );
}

export function PhoneComboLoading() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 py-3" aria-busy="true" aria-label="Memuat combo">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-24 rounded" />
        <Skeleton className="h-11 w-full rounded-none" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-11 w-28 rounded-none" />
        <Skeleton className="h-11 flex-1 rounded-none" />
      </div>
      <Skeleton className="h-11 w-full rounded-none" />
      <div className="flex flex-1 flex-col gap-2.5">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-28 w-full rounded-none border border-border" />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 border-t-2 border-foreground pt-3">
        <Skeleton className="h-10 w-28 rounded" />
        <Skeleton className="h-11 w-36 rounded-none" />
      </div>
    </div>
  );
}
