// When to push the outbox: on start, on foreground, after a level, on an account change and every few minutes.
// Pure of React and platform code: the client, clock and timers are injected, so tests run on a fake clock.
import type { FlushResult, GameEvent, PlayerState } from '@stackopolis/api-client';

export interface SyncClientLike {
  enqueue(event: GameEvent): Promise<void>;
  flush(): Promise<FlushResult>;
  pending(): Promise<GameEvent[]>;
  getState(): Promise<PlayerState>;
}

export type SyncReason = 'start' | 'foreground' | 'level' | 'account' | 'interval' | 'manual';

export interface SyncStatus {
  /** Sync is configured at all. False means an offline guest. */
  enabled: boolean;
  /** A user is attached, so flushes can reach the server. */
  signedIn: boolean;
  pending: number;
  /** Epoch ms of the last flush that emptied the outbox, or null. */
  lastSyncedAt: number | null;
  /** Last flush failed (offline, server error); the outbox is kept and retried. */
  lastFailed: boolean;
  syncing: boolean;
}

export const DEFAULT_INTERVAL_MS = 3 * 60_000;

export interface Timers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export function createSyncScheduler(opts: {
  client: SyncClientLike;
  now(): number;
  timers: Timers;
  intervalMs?: number;
  /** Called with the server-authoritative state after each flush that emptied the outbox. */
  onServerState?(server: PlayerState): void;
}) {
  const { client, timers, now } = opts;
  let status: SyncStatus = { enabled: true, signedIn: false, pending: 0, lastSyncedAt: null, lastFailed: false, syncing: false };
  let handle: unknown = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch };
    listeners.forEach((l) => l());
  };
  const refreshPending = async () => set({ pending: (await client.pending()).length });

  const api = {
    getStatus: () => status,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    /** Whether a user is attached. A guest with no session is offline: nothing is sent. */
    setSignedIn(signedIn: boolean) {
      set({ signedIn });
    },
    /** Writes the event to the outbox. Does not send; sending happens on a trigger. */
    async enqueue(...events: GameEvent[]) {
      for (const e of events) await client.enqueue(e);
      await refreshPending();
    },
    async trigger(reason: SyncReason): Promise<FlushResult | null> {
      void reason;
      if (!status.signedIn) {
        await refreshPending();
        return null;
      }
      set({ syncing: true });
      let res: FlushResult;
      try {
        res = await client.flush();
      } catch {
        set({ syncing: false, lastFailed: true });
        return null;
      }
      await refreshPending();
      if (res.ok) {
        set({ syncing: false, lastFailed: false, lastSyncedAt: now() });
        try {
          opts.onServerState?.(await client.getState());
        } catch {
          // A diagnostics callback must never break syncing.
        }
      } else set({ syncing: false, lastFailed: res.reason !== 'guest' });
      return res;
    },
    /** Starts the periodic flush. Call trigger('start') yourself once the account is known. */
    start() {
      if (handle !== null) return;
      handle = timers.setInterval(() => void api.trigger('interval'), opts.intervalMs ?? DEFAULT_INTERVAL_MS);
    },
    stop() {
      if (handle !== null) timers.clearInterval(handle);
      handle = null;
    },
  };
  return api;
}

export type SyncScheduler = ReturnType<typeof createSyncScheduler>;
