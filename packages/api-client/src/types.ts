import type { GameEvent, PlayerState } from '@stackopolis/game-core';

/** Async key-value storage (AsyncStorage, localStorage wrapper, in-memory...). */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface Account {
  userId: string;
  /** Returns a fresh access token (JWT). */
  getToken(): Promise<string>;
}

export interface Rejection {
  id: string;
  reason: string;
}

/** Contract of POST {baseUrl}/sync. */
export interface SyncResponse {
  accepted: string[];
  duplicate: string[];
  rejected: Rejection[];
  state: PlayerState;
  serverTime: number;
}

/** Contract of GET {baseUrl}/sync/events?after=<cursor>&limit=<n>. */
export interface PullResponse {
  events: GameEvent[];
  /** Opaque; pass back as `after`. null on the last page. */
  nextCursor: string | null;
  state: PlayerState;
  serverTime: number;
}

export type PullResult =
  | { ok: true; events: GameEvent[]; state: PlayerState; serverTime: number }
  | { ok: false; reason: 'guest' | 'offline' | 'unauthorized' | 'server-error'; events: GameEvent[] };

export interface PullOptions {
  /** Called after each page is received, in order. */
  onPage?: (events: GameEvent[], page: number) => void;
  /** Page size, server caps at 500. */
  pageSize?: number;
}

export type HydrateResult =
  | {
      ok: true;
      /** Union of server and local events by id, ordered by (at, id). */
      events: GameEvent[];
      /** Ids of local events the server does not have (queued for upload). */
      toUpload: string[];
      state: PlayerState;
    }
  | { ok: false; reason: 'guest' | 'offline' | 'unauthorized' | 'server-error' };

export interface ApiClientOptions {
  baseUrl: string;
  storage: KeyValueStorage;
  fetch?: typeof fetch;
  clock?: Clock;
  /** Storage key prefix. */
  namespace?: string;
  batchSize?: number;
  /** Retries per batch after the first attempt. */
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Optional jitter in [0,1) added as a fraction of the delay. Defaults to none (deterministic). */
  random?: () => number;
}

export type FlushResult =
  | { ok: true; sent: number; rejected: Rejection[] }
  | { ok: false; reason: 'guest' | 'offline' | 'unauthorized' | 'server-error'; sent: number; rejected: Rejection[] };

export type { GameEvent, PlayerState };
