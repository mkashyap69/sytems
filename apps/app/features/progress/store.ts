// Append-only game-core event log, persisted through a key-value adapter. PlayerState = replay(events).
// Pure of React and of platform code: storage, clock and id source are injected.
import { dedupeEvents, initialState, replay, type GameEvent, type PlayerState, type ReduceOptions } from '@stackopolis/game-core/core';
import { isUuid, toEventId, uuidV4FromBytes } from '../ids/uuid';

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** An event as callers write it: id and time are filled in unless given. */
export type NewEvent = DistributiveOmit<GameEvent, 'id' | 'at'> & {
  id?: string;
  at?: number;
  /**
   * A fixed name for a one-off event (e.g. 'onboarding-completed'). The id becomes a UUID v5 of the log's random salt
   * and the name: recording the name twice in one log is one event, but two players never share the id.
   */
  name?: string;
};

export interface ProgressSnapshot {
  ready: boolean;
  events: readonly GameEvent[];
  state: PlayerState;
}

export interface ProgressStore {
  load(): Promise<void>;
  getSnapshot(): ProgressSnapshot;
  subscribe(listener: () => void): () => void;
  /** Appends the event (ignored when its id is already in the log) and persists the log. */
  record(event: NewEvent): GameEvent;
  now(): number;
  /** Resolves when every pending write has finished. */
  flush(): Promise<void>;
  /** The storage key of the log that is loaded (or loading). */
  currentKey(): string;
  /**
   * Switches to another log (another player's on this device). Pending writes finish on the old key first, then the
   * snapshot is not ready until the new log is loaded. Events recorded in between land in the new log.
   */
  useKey(key: string): Promise<void>;
  /**
   * Replaces the log on screen with a downloaded one (the server's events plus this device's, from hydrate). Events
   * recorded meanwhile are kept. Does nothing and returns false unless `key` is still the log that is loaded, so a
   * download for one player can never land in another's log. Not reported through onRecord: these are already synced.
   */
  replaceLog(key: string, events: readonly GameEvent[]): boolean;
}

export const EVENTS_KEY = 'stackopolis.progress.events.v1';
/** Where a log keeps its random salt (a UUID created once per log), next to the log itself. */
export const saltKeyFor = (logKey: string) => `${logKey}.salt`;

export function createId(now: number, rand: () => number = Math.random): string {
  return `${now.toString(36)}-${Math.floor(rand() * 0x7fffffff).toString(36)}`;
}

function parseLog(raw: string | null): GameEvent[] | null {
  if (raw === null) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return null;
    return v.filter(
      (e): e is GameEvent =>
        !!e && typeof e === 'object' && typeof (e as GameEvent).id === 'string' && typeof (e as GameEvent).at === 'number' && typeof (e as GameEvent).type === 'string',
    );
  } catch {
    return null;
  }
}

export function createProgressStore(opts: {
  storage: KeyValueStorage;
  now?: () => number;
  rand?: () => number;
  /** Source of fresh event ids (UUID v4). Defaults to Math.random based bytes; the app injects a secure one. */
  newId?: () => string;
  /** Called once for every event newly appended by record() (not for stored ones), e.g. to enqueue it for sync. */
  onRecord?: (event: GameEvent) => void;
  key?: string;
  /** Chooses the key at first load (the app restores the last active player's log). Wins over `key`. */
  resolveKey?: () => Promise<string>;
  /** Passed to replay: the app gives real level counts per world for the world badges. */
  replayOptions?: ReduceOptions;
}): ProgressStore {
  let key = opts.key ?? EVENTS_KEY;
  let resolveKey = opts.resolveKey;
  const clock = opts.now ?? Date.now;
  const rand = opts.rand ?? Math.random;
  const newId = opts.newId ?? (() => uuidV4FromBytes(Array.from({ length: 16 }, () => Math.floor(rand() * 256))));
  let events: GameEvent[] = [];
  let salt: string | null = null;
  let ready = false;
  let loading: Promise<void> | null = null;
  let snapshot: ProgressSnapshot = { ready, events, state: initialState() };
  let writes: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  const rebuild = () => {
    snapshot = { ready, events, state: replay(events, initialState(), opts.replayOptions) };
    listeners.forEach((l) => l());
  };
  const persist = () => {
    // Key and data are captured now, so a later switch to another log cannot redirect this write.
    const k = key;
    const data = JSON.stringify(events);
    writes = writes.then(() => opts.storage.setItem(k, data)).catch(() => {});
  };

  return {
    load() {
      loading ??= (async () => {
        let stored: GameEvent[] = [];
        if (resolveKey) {
          try {
            key = await resolveKey();
          } catch {
            // Keep the default key.
          }
        }
        try {
          const raw = await opts.storage.getItem(key);
          const parsed = parseLog(raw);
          if (parsed) stored = parsed;
          else if (raw !== null) await opts.storage.setItem(`${key}.corrupt`, raw); // keep it, start fresh
        } catch {
          // Unreadable storage: play on with a log that lasts this session.
        }
        try {
          const storedSalt = await opts.storage.getItem(saltKeyFor(key));
          if (storedSalt && isUuid(storedSalt)) salt = storedSalt;
        } catch {
          // A fresh salt is made below.
        }
        salt ??= newId();
        try {
          await opts.storage.setItem(saltKeyFor(key), salt);
        } catch {
          // Unwritable storage: the salt lasts this session.
        }
        // Older logs used readable ids; the sync server needs UUIDs. v5 of the old id keeps replays idempotent.
        stored = stored.map((e) => (toEventId(e.id) === e.id ? e : ({ ...e, id: toEventId(e.id) } as GameEvent)));
        // Events recorded while loading are kept after the stored ones.
        events = dedupeEvents([...stored, ...events]);
        ready = true;
        persist();
        rebuild();
      })();
      return loading;
    },
    getSnapshot: () => snapshot,
    subscribe(l) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    record(input) {
      const at = input.at ?? clock();
      const { name, ...rest } = input;
      let id: string;
      if (name !== undefined) {
        salt ??= newId();
        id = toEventId(`${salt}:${name}`);
        // Logs from before salting used the unsalted name id: that counts as already recorded.
        if (events.some((e) => e.id === toEventId(name))) return events.find((e) => e.id === toEventId(name))!;
      } else id = rest.id !== undefined ? toEventId(rest.id) : newId();
      const event = { ...rest, at, id } as GameEvent;
      if (events.some((e) => e.id === event.id)) return event;
      events = [...events, event];
      persist();
      rebuild();
      opts.onRecord?.(event);
      return event;
    },
    replaceLog(forKey, incoming) {
      if (forKey !== key || !ready) return false;
      const next = dedupeEvents([...incoming.map((e) => ({ ...e, id: toEventId(e.id) }) as GameEvent), ...events]);
      events = next;
      persist();
      rebuild();
      return true;
    },
    now: clock,
    flush: () => writes,
    currentKey: () => key,
    async useKey(next) {
      await loading?.catch(() => {});
      if (next === key && ready) return;
      await writes;
      resolveKey = undefined; // an explicit switch beats the restored key
      key = next;
      events = [];
      salt = null;
      ready = false;
      loading = null;
      rebuild();
      await this.load();
    },
  };
}

/**
 * Records the device's UTC offset on first launch. The daily goal is not defaulted here: onboarding records it
 * (and a skipped goal step ends with Regular, 10 minutes). A fixed name, turned into a deterministic UUID v5,
 * makes this safe to call on every start.
 */
export function ensureDefaults(store: ProgressStore, tzOffsetMinutes: number): void {
  store.record({ name: 'default-timezone', type: 'TimezoneChanged', tz: tzOffsetMinutes });
}
