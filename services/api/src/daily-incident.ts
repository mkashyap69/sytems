import { z } from 'zod';
import { dailyIncidentNumber } from '@stackopolis/game-core';
import { evaluate, simulate } from '@stackopolis/sim-engine';
import type { Goal, Graph, Scenario } from '@stackopolis/sim-engine';

/** What the `scenario` column holds. `sim` and `goals` are the sim-engine's own types. */
export interface DailyScenario {
  title: string;
  /** Plain-words brief shown to the player. */
  brief: string;
  sim: Scenario;
  goals: Goal[];
}

export interface DailyIncident {
  date: string;
  scenario: DailyScenario;
  seed: number;
}

/** The numbers a design earns. Stars come from sim-engine `evaluate`. */
export interface VerifiedResult {
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  costPerMonth: number;
  p99Ms: number;
  errorRate: number;
}

/**
 * Re-simulate a submitted design server-side. Deterministic: the same (scenario, graph, seed) always gives
 * the same result. Throws when the graph cannot be simulated.
 */
export type VerifySubmission = (scenario: DailyScenario, graph: Graph, seed: number) => VerifiedResult;

export const verifySubmission: VerifySubmission = (scenario, graph, seed) => {
  const result = simulate(graph, scenario.sim, { seed });
  const ev = evaluate(graph, result, scenario.goals);
  return {
    passed: ev.passed,
    stars: ev.stars,
    costPerMonth: result.summary.costPerMonth,
    p99Ms: result.summary.p99Ms,
    errorRate: result.summary.errorRate,
  };
};

/** Tolerances when comparing a client's claim with the server's result (Stylized dollars and ms). */
export const CLAIM_COST_TOLERANCE = 0.5;
export const CLAIM_P99_TOLERANCE_MS = 1;

export interface ClaimedResult {
  stars: number;
  costPerMonth: number;
  p99Ms: number;
}

export function claimMatches(claimed: ClaimedResult, v: VerifiedResult): boolean {
  return (
    claimed.stars === v.stars &&
    Math.abs(claimed.costPerMonth - v.costPerMonth) <= CLAIM_COST_TOLERANCE &&
    Math.abs(claimed.p99Ms - v.p99Ms) <= CLAIM_P99_TOLERANCE_MS
  );
}

const id = z.string().min(1).max(64);
const name = z.string().min(1).max(80);
const num = z.number().finite();
const nodeBase = { id, plainName: name, realName: name, capacityRps: num.positive().max(1e9), baseLatencyMs: num.min(0).max(60_000), costPerMonth: num.min(0).max(1e9).optional() };

export const graphSchema = z.object({
  nodes: z
    .array(
      z.discriminatedUnion('kind', [
        z.object({ ...nodeBase, kind: z.literal('client') }),
        z.object({ ...nodeBase, kind: z.literal('loadBalancer') }),
        z.object({ ...nodeBase, kind: z.literal('server') }),
        z.object({ ...nodeBase, kind: z.literal('cache'), hitRatioTarget: num.min(0).max(1), warmupTauSec: num.min(0).max(3600) }),
        z.object({ ...nodeBase, kind: z.literal('database') }),
      ]),
    )
    .min(1)
    .max(40),
  edges: z.array(z.object({ from: id, to: id })).max(160),
});

export const claimedSchema = z.object({
  stars: z.number().int().min(0).max(3),
  costPerMonth: num.min(0),
  p99Ms: num.min(0),
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const submitSchema = z.object({ date: z.string().regex(DATE), graph: graphSchema, claimed: claimedSchema });

/** Score used for ranking: stars (more is better), then cost, then p99 (less is better). */
export interface Score {
  stars: number;
  costPerMonth: number;
  p99Ms: number;
}

/** Negative when `a` ranks ahead of `b`. */
export function compareScores(a: Score, b: Score): number {
  return b.stars - a.stars || a.costPerMonth - b.costPerMonth || a.p99Ms - b.p99Ms;
}

export interface StoredSubmission extends Score {
  userId: string;
  date: string;
  graph: Graph;
  claimed: ClaimedResult;
  errorRate: number;
  attempts: number;
}

export interface LeaderboardRow extends Score {
  userId: string;
  displayName: string;
}

export interface DailyIncidentRepository {
  getIncident(date: string): Promise<DailyIncident | null>;
  getSubmission(userId: string, date: string): Promise<StoredSubmission | null>;
  /** Insert or replace the user's single row for the date. */
  saveSubmission(row: StoredSubmission): Promise<void>;
  /** Best first, limited. Only verified results with at least one star. */
  top(date: string, limit: number): Promise<LeaderboardRow[]>;
  /** How many verified rows rank strictly ahead of `score` on that date. */
  countAhead(date: string, score: Score): Promise<number>;
}

export const LEADERBOARD_LIMIT = 50;

/** Incidents are global per UTC date. Accept up to UTC+14 ahead and one day behind (a late finisher). */
export function submissionDateAllowed(date: string, now: number): boolean {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return date <= day(now + 14 * 3_600_000) && date >= day(now - 24 * 3_600_000);
}

const isRealDate = (d: string) => DATE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

type Err = { status: 400 | 404 | 422; body: { error: string; verified?: VerifiedResult } };

export interface TodayResponse {
  date: string;
  number: number;
  title: string;
  brief: string;
  sim: Scenario;
  goals: Goal[];
  seed: number;
}

/** GET /daily-incident/today?date=. The puzzle and its seed are public to signed-in players. */
export async function handleGetIncident(deps: {
  date: string | null;
  repo: DailyIncidentRepository;
  now: number;
}): Promise<{ status: 200; body: TodayResponse } | Err> {
  const date = deps.date || new Date(deps.now).toISOString().slice(0, 10);
  if (!isRealDate(date)) return { status: 400, body: { error: 'date must be YYYY-MM-DD' } };
  const inc = await deps.repo.getIncident(date);
  if (!inc) return { status: 404, body: { error: 'no incident for that date' } };
  const { title, brief, sim, goals } = inc.scenario;
  return { status: 200, body: { date, number: dailyIncidentNumber(date), title, brief, sim, goals, seed: inc.seed } };
}

export interface SubmitResponse {
  verified: VerifiedResult;
  /** False when the design did not pass (nothing ranks) or an earlier submission was better. */
  stored: boolean;
  /** 1-based rank on the leaderboard after this submission, null when not ranked. */
  rank: number | null;
}

/**
 * POST /daily-incident/submit. Re-simulates the design with the day's seed. A claim that does not match the
 * verification is rejected (422) and nothing is stored. Only the best verified result per player and day is kept.
 */
export async function handleSubmit(deps: {
  userId: string;
  body: unknown;
  repo: DailyIncidentRepository;
  now: number;
  verify?: VerifySubmission;
}): Promise<{ status: 200; body: SubmitResponse } | Err> {
  const parsed = submitSchema.safeParse(deps.body);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { status: 400, body: { error: `invalid: ${i?.path.join('.') || 'body'} ${i?.message ?? ''}`.trim() } };
  }
  const { date, graph, claimed } = parsed.data;
  if (!isRealDate(date) || !submissionDateAllowed(date, deps.now)) {
    return { status: 400, body: { error: 'that incident is not open for submissions' } };
  }
  const inc = await deps.repo.getIncident(date);
  if (!inc) return { status: 404, body: { error: 'no incident for that date' } };

  let verified: VerifiedResult;
  try {
    verified = (deps.verify ?? verifySubmission)(inc.scenario, graph as Graph, inc.seed);
  } catch {
    return { status: 422, body: { error: 'the design could not be simulated' } };
  }
  if (!claimMatches(claimed, verified)) {
    return { status: 422, body: { error: 'claimed result does not match the verified result', verified } };
  }
  if (verified.stars < 1) return { status: 200, body: { verified, stored: false, rank: null } };

  const prev = await deps.repo.getSubmission(deps.userId, date);
  const score: Score = { stars: verified.stars, costPerMonth: verified.costPerMonth, p99Ms: verified.p99Ms };
  const better = !prev || compareScores(score, prev) < 0;
  if (better) {
    await deps.repo.saveSubmission({
      userId: deps.userId,
      date,
      graph: graph as Graph,
      claimed,
      ...score,
      errorRate: verified.errorRate,
      attempts: (prev?.attempts ?? 0) + 1,
    });
  } else if (prev) {
    await deps.repo.saveSubmission({ ...prev, attempts: prev.attempts + 1 });
  }
  const best = better ? score : prev!;
  return {
    status: 200,
    body: { verified, stored: better, rank: (await deps.repo.countAhead(date, best)) + 1 },
  };
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  stars: number;
  costPerMonth: number;
  p99Ms: number;
  isMe: boolean;
}

export interface LeaderboardResponse {
  date: string;
  entries: LeaderboardEntry[];
  /** The caller's own entry when they rank below the listed ones. */
  me: LeaderboardEntry | null;
}

/** GET /daily-incident/leaderboard?date=. Sorted by stars, then cost, then p99. No user ids leave the server. */
export async function handleLeaderboard(deps: {
  userId: string;
  date: string | null;
  repo: DailyIncidentRepository;
  now: number;
}): Promise<{ status: 200; body: LeaderboardResponse } | Err> {
  const date = deps.date || new Date(deps.now).toISOString().slice(0, 10);
  if (!isRealDate(date)) return { status: 400, body: { error: 'date must be YYYY-MM-DD' } };
  const rows = await deps.repo.top(date, LEADERBOARD_LIMIT);
  const entries: LeaderboardEntry[] = rows.map((r, i) => ({
    rank: i + 1,
    displayName: r.displayName.trim() || 'Anonymous citizen',
    stars: r.stars,
    costPerMonth: r.costPerMonth,
    p99Ms: r.p99Ms,
    isMe: r.userId === deps.userId,
  }));
  let me: LeaderboardEntry | null = null;
  if (!entries.some((e) => e.isMe)) {
    const mine = await deps.repo.getSubmission(deps.userId, date);
    if (mine && mine.stars >= 1) {
      me = {
        rank: (await deps.repo.countAhead(date, mine)) + 1,
        displayName: 'You',
        stars: mine.stars,
        costPerMonth: mine.costPerMonth,
        p99Ms: mine.p99Ms,
        isMe: true,
      };
    }
  }
  return { status: 200, body: { date, entries, me } };
}
