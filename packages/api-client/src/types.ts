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

/** Contract of GET {baseUrl}/league. */
export interface LeagueStanding {
  rank: number;
  displayName: string;
  weeklyXp: number;
  isMe: boolean;
  zone: 'promote' | 'safe' | 'demote';
}

export interface LeagueResponse {
  optedIn: boolean;
  /** Monday label of the league week (YYYY-MM-DD). */
  weekStart: string;
  tier: number | null;
  tierName: string | null;
  standings: LeagueStanding[];
  me: { rank: number; weeklyXp: number } | null;
  promoteCount: number;
  demoteCount: number;
}

/** Contract of GET {baseUrl}/daily-incident/today. sim and goals are sim-engine's Scenario and Goal[]. */
export interface DailyIncidentPuzzle {
  date: string;
  number: number;
  title: string;
  brief: string;
  sim: unknown;
  goals: unknown[];
  seed: number;
}

export interface DailyIncidentClaim {
  stars: number;
  costPerMonth: number;
  p99Ms: number;
}

export interface DailyIncidentSubmission {
  date: string;
  /** sim-engine Graph. */
  graph: unknown;
  claimed: DailyIncidentClaim;
}

export interface VerifiedIncidentResult {
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  costPerMonth: number;
  p99Ms: number;
  errorRate: number;
}

export interface DailyIncidentSubmitResponse {
  verified: VerifiedIncidentResult;
  stored: boolean;
  rank: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  stars: number;
  costPerMonth: number;
  p99Ms: number;
  isMe: boolean;
}

export interface DailyIncidentLeaderboard {
  date: string;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export type CallFailure = 'guest' | 'offline' | 'unauthorized' | 'server-error' | 'not-found' | 'rejected';

/** Result of the read and submit calls. `rejected` carries the server's message (and verified result, if any). */
export type CallResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: CallFailure; error?: string; verified?: VerifiedIncidentResult };

export type { GameEvent, PlayerState };
