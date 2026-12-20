import { Either } from "effect";
import { useCallback, useEffect, useState } from "react";
import { useMutation, useStream } from "~/components/Loader";
import { service } from "~/services";
import { LIVE_IDLE, type LiveState } from "~/services/sync";

/**
 * The live-sync switch, as one read/write pair.
 *
 * The service's stream is the truth — it is what the connection acts on — and the
 * local copy moves the moment the switch is clicked so the control tracks the
 * pointer instead of the network. A refused write puts the copy back on the
 * stored value, so the switch can only ever show a state the app is actually in.
 *
 * The connection status, retry deadline and message come from the service, not
 * this hook: the panel is free to unmount and the live connection keeps running.
 */
export function useLiveSync() {
  const res = useStream(service.sync.live.changes);
  const stored = res.type === "success" ? res.data : LIVE_IDLE;
  const { pending, error, mutate } = useMutation(service.sync.live.set);

  const [live, setLive] = useState<LiveState>(stored);
  useEffect(() => setLive(stored), [stored]);

  const toggle = useCallback(
    (enabled: boolean) => {
      setLive((current) => ({ ...current, enabled }));
      void mutate({ enabled }).then((either) => {
        if (Either.isLeft(either)) setLive(stored);
      });
    },
    [mutate, stored],
  );

  return { live, enabled: live.enabled, pending, error, toggle };
}
