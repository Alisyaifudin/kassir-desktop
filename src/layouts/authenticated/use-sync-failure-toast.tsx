import { useEffect, useRef } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useSyncRun } from "~/components/sync/use-sync";
import { useNavigate } from "~/services/route/react";

const TOAST_ID = "sync-failed";

/**
 * A failed sync run is reported as a toast with one action: open the
 * Sinkronisasi screen, where the run's own log explains what happened. The dot
 * beside the shop name only says whether the live connection is up, so a failed
 * push/pull needs this separate, actionable notice.
 *
 * Keyed by `finishedAt` rather than `error`: a later failure with the same
 * message is still a new event (and a dismissal of the previous toast must not
 * silence it). The fixed toast id keeps a burst of failures from stacking.
 */
export function useSyncFailureToast(): void {
  const { state } = useSyncRun();
  const navigate = useNavigate();
  const announced = useRef<number | null>(null);

  useEffect(() => {
    if (state.status !== "failed" || state.finishedAt === null) return;
    if (announced.current === state.finishedAt) return;
    announced.current = state.finishedAt;

    const description = state.error ?? state.message;
    toast.error("Sinkronisasi gagal", {
      id: TOAST_ID,
      description: description === "" ? undefined : description,
      duration: 10_000,
      action: {
        label: (
          <span className="inline-flex items-center gap-1.5">
            <ExternalLink className="size-4" aria-hidden="true" />
            Lihat log
          </span>
        ),
        onClick: () => {
          toast.dismiss(TOAST_ID);
          navigate("/setting/sync");
        },
      },
    });
  }, [state.status, state.finishedAt, state.error, state.message, navigate]);
}
