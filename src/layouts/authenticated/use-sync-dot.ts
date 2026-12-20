import { useEffect, useState } from "react";
import { useStream } from "~/components/Loader";
import { useSyncRun } from "~/components/sync/use-sync";
import { service } from "~/services";
import { isRunning, LIVE_IDLE } from "~/services/sync";

export type SyncDotState = {
  /** Live sync is opted in, so the connection means something to show. */
  visible: boolean;
  connected: boolean;
  /** A sync run is moving rows right now. */
  pulsing: boolean;
  /** Tooltip and screen-reader phrase for the dot. */
  label: string;
};

/**
 * The live-sync connection at a glance: a dot beside the shop name.
 *
 * Hidden while live sync is off — an opt-in feature that is off should not paint
 * a standing red warning next to the shop's name. When it is on, the dot is green
 * only while the socket says `connected`; connecting, reconnecting, revoked and
 * unsupported states are all the same "not connected" red to the operator. A
 * sync run (live, auto or manual) makes it pulse so background work is visible
 * without a floating badge.
 */
export function useSyncDot(): SyncDotState {
  const liveRes = useStream(service.sync.live.changes);
  const { state } = useSyncRun();
  const live = liveRes.type === "success" ? liveRes.data : LIVE_IDLE;
  const running = isRunning(state);
  const [recentlySynced, setRecentlySynced] = useState(false);

  // A live push/pull can finish in ~200 ms, shorter than one ping cycle. Hold
  // the pulse briefly after the run settles so an operator actually sees that
  // a sync happened instead of catching a single frame.
  useEffect(() => {
    if (running) {
      setRecentlySynced(true);
      return;
    }
    if (state.finishedAt === null) return;
    const timer = window.setTimeout(() => setRecentlySynced(false), 600);
    return () => window.clearTimeout(timer);
  }, [running, state.finishedAt]);

  if (!live.enabled) return { visible: false, connected: false, pulsing: false, label: "" };

  const connected = live.connection === "connected";
  const pulsing = running || recentlySynced;
  const base = connected
    ? "Sinkronisasi langsung terhubung"
    : "Sinkronisasi langsung terputus";

  return {
    visible: true,
    connected,
    pulsing,
    label: pulsing ? `${base}, sedang menyinkronkan` : base,
  };
}
