// Daily Incident, the pure parts: the starter town and palette every puzzle uses, an offline practice puzzle, turning a run
// into the claim the server verifies, and plain-words readings of the server's answers. No React, no engine import
// (types only), so it stays out of the Home bundle.
import type {
  CallResult,
  DailyIncidentLeaderboard,
  DailyIncidentPuzzle,
  DailyIncidentSubmission,
  DailyIncidentSubmitResponse,
  LeaderboardEntry,
  VerifiedIncidentResult,
} from '@stackopolis/api-client';
import { dailyIncidentNumber, type ShareInput } from '@stackopolis/game-core/share';
import type { Evaluation, Goal, GoalResult, Graph, GraphSpec, Scenario, SimResult } from '@stackopolis/sim-engine';

/** The puzzle gives the traffic and the goals; every Daily Incident starts from this same small town. */
export const DAILY_STARTER: GraphSpec = {
  nodes: [
    { id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'hostgate', kind: 'loadBalancer', plainName: 'Host gate', realName: 'Load balancer' },
    { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    { id: 'storeroom', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
  ],
  edges: [
    { from: 'client', to: 'hostgate' },
    { from: 'hostgate', to: 'kitchen' },
    { from: 'kitchen', to: 'storeroom' },
  ],
};
export const DAILY_PALETTE: readonly string[] = ['loadBalancer', 'server', 'cache', 'database'];

export interface DailyPuzzle {
  date: string;
  number: number;
  title: string;
  brief: string;
  sim: Scenario;
  goals: Goal[];
  seed: number;
  /** True for the built-in practice puzzle: there is no server puzzle, so nothing can be posted. */
  practice: boolean;
}

/** UTC date of the instant, the way the server names days. */
export const utcDate = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** The same puzzle for everyone offline: lunch rush with a spike. Starts failing, a ready shelf fixes it. */
export function practicePuzzle(date: string): DailyPuzzle {
  return {
    date,
    number: dailyIncidentNumber(date),
    title: 'Lunch rush (practice)',
    brief: 'The lunch queue is out of the door and orders are timing out. Keep the slowest orders under 200 ms and almost none failing.',
    sim: { durationSec: 24, traffic: { readRps: 450, writeRps: 30, curve: 'spike', spike: { atSec: 10, durationSec: 8, multiplier: 1.6 } }, events: [] },
    goals: [
      { type: 'p99LatencyMs', max: 200 },
      { type: 'errorRate', max: 0.01 },
    ],
    seed: 20260101,
    practice: true,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

/** Checks the shape of the server's puzzle before the engine sees it. Null when it cannot be played. */
export function puzzleFromServer(p: DailyIncidentPuzzle): DailyPuzzle | null {
  if (!isObj(p.sim) || !isObj((p.sim as { traffic?: unknown }).traffic) || !Array.isArray(p.goals) || p.goals.length === 0) return null;
  if (!p.goals.every((g) => isObj(g) && typeof g.type === 'string')) return null;
  if (typeof p.seed !== 'number' || typeof p.date !== 'string') return null;
  return {
    date: p.date,
    number: p.number,
    title: p.title,
    brief: p.brief,
    sim: p.sim as unknown as Scenario,
    goals: p.goals as Goal[],
    seed: p.seed,
    practice: false,
  };
}

/** Why the practice puzzle is being shown, in plain words. */
export type PracticeReason = 'guest' | 'offline' | 'not-found' | 'error';
export function practiceNotice(reason: PracticeReason): string {
  switch (reason) {
    case 'guest':
      return 'Sign in to play the real puzzle and post your score. This is a practice incident.';
    case 'offline':
      return 'No connection, so this is a practice incident. Your score cannot be posted.';
    case 'not-found':
      return "Today's incident is not out yet, so this is a practice incident.";
    case 'error':
      return 'The town hall did not answer, so this is a practice incident. Your score cannot be posted.';
  }
}

export function practiceReasonOf(res: CallResult<DailyIncidentPuzzle>): PracticeReason | null {
  if (res.ok) return null;
  return res.reason === 'guest' ? 'guest' : res.reason === 'offline' ? 'offline' : res.reason === 'not-found' ? 'not-found' : 'error';
}

export interface RunLike {
  graph: Graph;
  result: Pick<SimResult, 'summary'>;
  evaluation: Pick<Evaluation, 'stars' | 'passed' | 'results'>;
}

/** What the player claims; the server re-simulates and compares. */
export function submissionOf(date: string, run: RunLike): DailyIncidentSubmission {
  return {
    date,
    graph: run.graph,
    claimed: { stars: run.evaluation.stars, costPerMonth: run.result.summary.costPerMonth, p99Ms: run.result.summary.p99Ms },
  };
}

const SHORT: Record<string, string> = {
  p99LatencyMs: 'Speed',
  errorRate: 'Failed orders',
  readPathIncludes: 'Read path',
  noSinglePointOfFailure: 'No weak spot',
  survives: 'Survives trouble',
  budget: 'Budget',
  monthlyCost: 'Cost',
  queueLagSec: 'Queue lag',
  staleReadRate: 'Fresh data',
  availability: 'Uptime',
};
export const shortGoalLabel = (g: Goal): string => SHORT[g.type] ?? g.type;

/** A failed goal that missed by less than this much (15%) counts as "near". */
export const NEAR_MARGIN = 0.15;

export function goalNear(r: GoalResult): boolean {
  if (r.passed || typeof r.actual !== 'number') return false;
  const g = r.goal;
  switch (g.type) {
    case 'p99LatencyMs':
    case 'errorRate':
    case 'monthlyCost':
    case 'queueLagSec':
    case 'staleReadRate': {
      const max = g.max;
      return max > 0 && r.actual <= max * (1 + NEAR_MARGIN);
    }
    case 'budget':
      return g.maxCost > 0 && r.actual <= g.maxCost * (1 + NEAR_MARGIN);
    case 'availability':
      return r.actual >= g.min - 0.01;
    default:
      return false;
  }
}

/** Inputs for game-core's share payload. The app never adds a name, id or e-mail. */
export function shareInputFor(date: string, run: RunLike, streak?: number): ShareInput {
  return {
    kind: 'daily-incident',
    date,
    stars: run.evaluation.stars,
    costPerMonth: run.result.summary.costPerMonth,
    p99Ms: run.result.summary.p99Ms,
    goals: run.evaluation.results.map((r) => ({ label: shortGoalLabel(r.goal), passed: r.passed, near: goalNear(r) })),
    ...(streak ? { streak } : {}),
  };
}

export type SubmitView =
  | { kind: 'posted'; rank: number | null; stored: boolean; verified: VerifiedIncidentResult; message: string }
  /** The server's numbers differ from the device's. Shows the server's result. */
  | { kind: 'differs'; verified: VerifiedIncidentResult; message: string }
  | { kind: 'sign-in'; message: string }
  | { kind: 'offline'; message: string }
  | { kind: 'error'; message: string };

const ordinal = (n: number) => `#${n}`;

export function submitView(res: CallResult<DailyIncidentSubmitResponse>): SubmitView {
  if (res.ok) {
    const { verified, rank, stored } = res.data;
    const message =
      rank === null
        ? 'Verified, but this design earned no stars, so it is not on the leaderboard.'
        : stored
          ? `Posted. You are ${ordinal(rank)} on today's leaderboard.`
          : `Verified. Your earlier design is better, so it stays. You are ${ordinal(rank)}.`;
    return { kind: 'posted', rank, stored, verified, message };
  }
  switch (res.reason) {
    case 'guest':
      return { kind: 'sign-in', message: 'Sign in to post your score.' };
    case 'offline':
      return { kind: 'offline', message: 'No connection. Your design is kept here; try again when you are back online.' };
    case 'unauthorized':
      return { kind: 'sign-in', message: 'Your sign-in ran out. Sign in again to post your score.' };
    case 'rejected':
      if (res.verified) {
        return {
          kind: 'differs',
          verified: res.verified,
          message: 'The town hall ran your design and got different numbers than your device. Its numbers are the ones that count.',
        };
      }
      return { kind: 'error', message: res.error ?? 'The town hall did not accept this design.' };
    default:
      return { kind: 'error', message: 'The town hall did not answer. Try again in a moment.' };
  }
}

export interface LeaderboardRowView {
  rank: number;
  name: string;
  stars: number;
  cost: string;
  p99: string;
  isMe: boolean;
}

const rowOf = (e: LeaderboardEntry): LeaderboardRowView => ({
  rank: e.rank,
  name: e.isMe ? 'You' : e.displayName,
  stars: e.stars,
  cost: `${Math.round(e.costPerMonth)} per month`,
  p99: `${Math.round(e.p99Ms)} ms`,
  isMe: e.isMe,
});

export interface LeaderboardView {
  rows: LeaderboardRowView[];
  /** My row when it is below the listed ones. */
  me: LeaderboardRowView | null;
  myRank: number | null;
  empty: boolean;
}

export function leaderboardView(lb: DailyIncidentLeaderboard): LeaderboardView {
  const rows = lb.entries.map(rowOf);
  const me = lb.me ? rowOf(lb.me) : null;
  const mine = rows.find((r) => r.isMe) ?? me;
  return { rows, me, myRank: mine?.rank ?? null, empty: rows.length === 0 && !me };
}
