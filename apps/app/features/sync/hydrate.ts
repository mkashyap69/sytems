// Progress download for a signed-in member: on a new device (or when the local log is empty or old) pull the server log,
// merge it with this member's own local log, and put the result on screen. Pure: the client, store, storage, clock and
// timers are injected, so tests run without a network.
//
// Namespacing rules this relies on (features/progress/namespace.ts):
//  - only a member (email account) is hydrated, and only into that member's own slot; a guest log is never merged into
//    another account, and an anonymous guest has nothing to restore;
//  - the result is applied only if that member's slot is still the one on screen and their client is still the active
//    one when the download comes back; otherwise it is dropped.
import type { GameEvent, HydrateResult } from '@stackopolis/api-client';

export type HydrationStatus = 'idle' | 'running' | 'failed';
export interface HydrationState {
  status: HydrationStatus;
  /** The member being restored or retried. */
  userId: string | null;
}

export const HYDRATE_STALE_MS = 6 * 3_600_000;
const RETRY_BASE_MS = 15_000;
const RETRY_MAX_MS = 10 * 60_000;
export const hydratedKey = (userId: string) => `stackopolis.sync.hydratedAt.v1.${userId}`;

export interface HydratorDeps {
  switcher: { hydrate(userId: string, local: readonly GameEvent[]): Promise<HydrateResult> };
  store: {
    currentKey(): string;
    getSnapshot(): { ready: boolean; events: readonly GameEvent[] };
    replaceLog(key: string, events: readonly GameEvent[]): boolean;
  };
  storage: { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> };
  slotKeyForUser(userId: string): string;
  now(): number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  staleMs?: number;
}

export type HydrateOutcome = 'restored' | 'skipped' | 'failed' | 'dropped';

/** A log with nothing but the automatic timezone record is as good as empty. */
export function isEmptyLog(events: readonly GameEvent[]): boolean {
  return events.every((e) => e.type === 'TimezoneChanged');
}

export function createHydrator(deps: HydratorDeps) {
  const { store } = deps;
  const staleMs = deps.staleMs ?? HYDRATE_STALE_MS;
  let state: HydrationState = { status: 'idle', userId: null };
  const listeners = new Set<() => void>();
  const set = (next: HydrationState) => {
    state = next;
    listeners.forEach((l) => l());
  };
  let inflight: { userId: string; promise: Promise<HydrateOutcome> } | null = null;
  let retry: { handle: unknown } | null = null;
  let attempts = 0;
  let member: string | null = null;

  const cancelRetry = () => {
    if (retry) deps.timers.clearTimeout(retry.handle);
    retry = null;
  };

  async function needed(userId: string): Promise<boolean> {
    const raw = await deps.storage.getItem(hydratedKey(userId));
    const last = raw === null ? NaN : Number(raw);
    if (!Number.isFinite(last)) return true;
    if (deps.now() - last > staleMs) return true;
    return isEmptyLog(store.getSnapshot().events);
  }

  async function attempt(userId: string): Promise<HydrateOutcome> {
    const key = deps.slotKeyForUser(userId);
    if (store.currentKey() !== key || !store.getSnapshot().ready) return 'dropped';
    set({ status: 'running', userId });
    let r: HydrateResult;
    try {
      r = await deps.switcher.hydrate(userId, store.getSnapshot().events);
    } catch {
      r = { ok: false, reason: 'offline' };
    }
    if (member !== userId) return 'dropped'; // someone else is signed in now
    if (!r.ok) {
      if (r.reason === 'guest') {
        set({ status: 'idle', userId: null }); // nobody attached: nothing to retry
        return 'dropped';
      }
      set({ status: 'failed', userId });
      const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempts++);
      cancelRetry();
      retry = { handle: deps.timers.setTimeout(() => void api.run({ userId, isAnonymous: false }, true), delay) };
      return 'failed';
    }
    if (!store.replaceLog(key, r.events)) {
      set({ status: 'idle', userId: null });
      return 'dropped';
    }
    attempts = 0;
    cancelRetry();
    await deps.storage.setItem(hydratedKey(userId), String(deps.now()));
    set({ status: 'idle', userId: null });
    return 'restored';
  }

  const api = {
    getState: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    /**
     * Restores a member's progress when it is needed (never signed in on this device, empty log, or not checked for a
     * while), or always with `force`. Anonymous guests and signed-out players do nothing. One run per member at a time.
     * When it resolves 'restored', the caller flushes (hydrate queued any local-only events).
     */
    async run(acc: { userId: string; isAnonymous: boolean } | null, force = false): Promise<HydrateOutcome> {
      if (!acc || acc.isAnonymous) {
        api.stop();
        return 'skipped';
      }
      if (member !== acc.userId) {
        cancelRetry();
        attempts = 0;
        member = acc.userId;
      }
      if (inflight && inflight.userId === acc.userId) return inflight.promise;
      if (!force && !(await needed(acc.userId))) return 'skipped';
      const promise = attempt(acc.userId).finally(() => {
        if (inflight?.promise === promise) inflight = null;
      });
      inflight = { userId: acc.userId, promise };
      return promise;
    },
    /** App came to the foreground: retry a failed download right away. */
    retryNow(): Promise<HydrateOutcome> | null {
      if (state.status !== 'failed' || !member) return null;
      cancelRetry();
      return api.run({ userId: member, isAnonymous: false }, true);
    },
    /** Signed out or switched to a guest: forget the member; an answer still on its way is dropped. */
    stop() {
      cancelRetry();
      member = null;
      attempts = 0;
      if (state.status !== 'idle') set({ status: 'idle', userId: null });
    },
  };
  return api;
}

export type Hydrator = ReturnType<typeof createHydrator>;
