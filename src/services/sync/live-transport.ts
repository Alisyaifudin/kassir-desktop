import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Context, Effect, Layer, PubSub, Stream } from "effect";
import { log } from "~/lib/log";

/**
 * The event bridge for the persistent live WebSocket in `src-tauri/src/sync_live.rs`.
 *
 * The socket itself lives in Rust because the window CSP (`connect-src 'self' ipc:`)
 * blocks a webview connection to the user-configured sync host, and because the
 * process-stable `X-Kassir-Client-Id` has to be the exact same value on the WS
 * handshake and on every push HTTP request. Rust owns that id; this module only
 * turns its events into three Effect streams (`states`, `hints`, `resyncs`) that
 * `services/sync/live.ts` can subscribe to, and invokes the start/stop commands.
 *
 * `states`, `hints` and `resyncs` are hints and status only. No rows, bookmarks or
 * acks travel through here: a hint wakes the normal v2 pull/merge path, and a
 * resync wakes a full catch-up.
 */
export type LiveTransportStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unauthorized"
  | "unsupported"
  | "stopped";

export type LiveTransportStateEvent = {
  state: LiveTransportStatus;
  attempt: number;
  retryInMs: number | null;
  message: string | null;
};

/** One `changed` frame from the hub: which group moved, and the highest applied seq. */
export type LiveTransportHintEvent = {
  group: string;
  seq: number | null;
};

/** A server `resync` request (in-process admin data wipe): full catch-up. */
export type LiveTransportResyncEvent = {
  reason: string | null;
};

export type LiveEndpoint = {
  baseUrl: string;
  token: string;
  deviceId: string;
};

export type SyncLiveTransport = {
  /** Idempotently attaches the Tauri event listeners. */
  listen: () => Effect.Effect<void, Error>;
  start: (endpoint: LiveEndpoint) => Promise<void>;
  stop: () => Promise<void>;
  states: Stream.Stream<LiveTransportStateEvent>;
  hints: Stream.Stream<LiveTransportHintEvent>;
  resyncs: Stream.Stream<LiveTransportResyncEvent>;
};

export class SyncLiveTransportService extends Context.Tag("SyncLiveTransportService")<
  SyncLiveTransportService,
  SyncLiveTransport
>() {}

const STATE_EVENT = "sync-live-state";
const HINT_EVENT = "sync-live-hint";
const RESYNC_EVENT = "sync-live-resync";

export const SyncLiveTransportLive = Layer.effect(
  SyncLiveTransportService,
  Effect.gen(function* () {
    // Replay acts as the subscription barrier: `sync_live_start` may connect and
    // emit `connecting`/`connected` (or an early hint) before the Effect
    // listeners have subscribed. A late subscriber still receives the latest
    // state and recent hints instead of missing the initial catch-up wakeup.
    const stateBus = yield* PubSub.unbounded<LiveTransportStateEvent>({ replay: 1 });
    const hintBus = yield* PubSub.unbounded<LiveTransportHintEvent>({ replay: 64 });
    const resyncBus = yield* PubSub.unbounded<LiveTransportResyncEvent>({ replay: 1 });

    let listening: Promise<void> | null = null;

    const attach = Effect.tryPromise({
      try: () => {
        if (listening !== null) return listening;
        const pending = (async () => {
          await listen<LiveTransportStateEvent>(STATE_EVENT, (event) => {
            void Effect.runFork(PubSub.publish(stateBus, event.payload));
          });
          await listen<LiveTransportHintEvent>(HINT_EVENT, (event) => {
            void Effect.runFork(PubSub.publish(hintBus, event.payload));
          });
          await listen<LiveTransportResyncEvent>(RESYNC_EVENT, (event) => {
            void Effect.runFork(PubSub.publish(resyncBus, event.payload));
          });
        })().catch((cause: unknown) => {
          // A failed attach must be retryable: keeping a rejected promise would
          // leave every later arm with the same failure.
          listening = null;
          throw cause;
        });
        listening = pending;
        return pending;
      },
      catch: (cause) => new Error(`Gagal mendengarkan event live sync: ${String(cause)}`),
    }).pipe(
      Effect.asVoid,
      Effect.tapError((error) =>
        Effect.sync(() => log.error(new Error(`sync live: ${error.message}`))),
      ),
    );

    return {
      listen: () => attach,
      start: async (endpoint) => {
        await invoke("sync_live_start", {
          baseUrl: endpoint.baseUrl,
          token: endpoint.token,
          deviceId: endpoint.deviceId,
        });
      },
      stop: async () => {
        await invoke("sync_live_stop");
      },
      states: Stream.fromPubSub(stateBus),
      hints: Stream.fromPubSub(hintBus),
      resyncs: Stream.fromPubSub(resyncBus),
    } satisfies SyncLiveTransport;
  }),
);
