import type { GameEvent, PlayerState } from '@stackopolis/game-core/core';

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

export type CallFailure = 'guest' | 'offline' | 'unauthorized' | 'server-error' | 'not-found' | 'rejected' | 'quota-exceeded';

/** 429 body of the AI routes: today's free allowance for that route is used up. */
export interface QuotaExceeded {
  route: AiQuotaRoute;
  limit: number;
  used: number;
  /** ISO time when the counts reset (next UTC midnight). */
  resetsAt: string;
  /** Plain-words text, safe to show. */
  message: string;
}

/** Result of the read and submit calls. `rejected` carries the server's message (and verified result, if any). */
export type CallResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: CallFailure;
      /** Machine code from the server (for example input_too_long, conflict, interview_finished). */
      error?: string;
      /** Plain-words text from the server, when it sent one. */
      message?: string;
      verified?: VerifiedIncidentResult;
      /** Set when reason is 'quota-exceeded'. */
      quota?: QuotaExceeded;
    };

// ---- AI (Phase 3). Contracts of POST {baseUrl}/ai/teach-pip, /ai/hint and /ai/interview. ----

export type AiQuotaRoute = 'teach_pip' | 'interview_start' | 'interview_turn' | 'interview_finish' | 'hint';

/** Today's use of the route this call counted against. */
export interface AiQuota {
  route: AiQuotaRoute;
  limit: number;
  used: number;
}

/**
 * Why the model gave no usable answer. The app should then show the model answer and checklist.
 * `refusal` and `invalid_output` are not worth retrying immediately; `rate_limited` and `unavailable` may be later.
 */
export type AiFallbackReason = 'refusal' | 'truncated' | 'invalid_output' | 'rate_limited' | 'unavailable';

export type AiResponse<T> =
  | ({ status: 'ok'; quota?: AiQuota } & T)
  | { status: 'fallback'; reason: AiFallbackReason; message: string; quota?: AiQuota };

export interface TeachPipConcept {
  title: string;
  plain: string;
  builder: string;
  interview: string;
  interviewNotes: string;
}

export interface TeachPipRequest {
  concept: TeachPipConcept;
  question: string;
  explanation: string;
}

export interface TeachPipGrade {
  /** 0 to 1. */
  score: number;
  rubric: { criterion: string; met: boolean; note: string }[];
  misconception: string | null;
  feedback: string;
  followUp: string;
}

export interface AiGraph {
  nodes: { id: string; kind: string; plainName?: string; capacityRps?: number; costPerMonth?: number }[];
  edges: { from: string; to: string }[];
}

export interface HintRequest {
  beat: { title: string; goals: string[]; starter: AiGraph };
  graph: AiGraph;
  /** The last run's explain() lines. */
  explainLines: string[];
  level: 1 | 2 | 3;
}

export type DoorId = 'clarify' | 'estimate' | 'contract' | 'data' | 'sketch' | 'deep_dive' | 'stress_test';
export type InterviewFlag = 'off_topic' | 'injection_attempt' | 'too_vague' | 'rambling' | 'skipped_ahead';

export interface InterviewStarted {
  sessionId: string;
  door: DoorId;
  /** Wren's opening line. */
  reply: string;
  maxTurns: number;
}

export interface InterviewTurnReply {
  reply: string;
  /** The door the interview is on now (the server decides). */
  door: DoorId;
  doorComplete: boolean;
  flags: InterviewFlag[];
  /** True after the last door: call interview.finish next. */
  readyToFinish: boolean;
  turnsLeft: number;
}

export interface InterviewScorecard {
  scores: Record<DoorId, { score: 0 | 1 | 2 | 3; note: string }>;
  strengths: string[];
  gaps: string[];
  /** 0 to 1. */
  readiness: number;
}

export interface InterviewFinished {
  scorecard: InterviewScorecard;
  /** True when this interview was already scored and nothing was charged. */
  alreadyFinished?: boolean;
}

export type { GameEvent, PlayerState };
