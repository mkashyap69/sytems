import { buildGraph, evaluate, simulate, type GraphSpec } from '@stackopolis/sim-engine';
import type { CallResult, DailyIncidentLeaderboard, DailyIncidentPuzzle, DailyIncidentSubmitResponse } from '@stackopolis/api-client';
import { buildSharePayload } from '@stackopolis/game-core/share';
import { describe, expect, it } from 'vitest';
import {
  DAILY_PALETTE,
  DAILY_STARTER,
  goalNear,
  leaderboardView,
  practiceNotice,
  practicePuzzle,
  practiceReasonOf,
  puzzleFromServer,
  shareInputFor,
  submissionOf,
  submitView,
  utcDate,
} from './daily';

const play = (spec: GraphSpec, date = '2026-05-20') => {
  const p = practicePuzzle(date);
  const graph = buildGraph(spec);
  const result = simulate(graph, p.sim, { seed: p.seed });
  return { graph, result, evaluation: evaluate(graph, result, p.goals) };
};

const withShelf: GraphSpec = {
  nodes: [...DAILY_STARTER.nodes, { id: 'shelf', kind: 'cache', plainName: 'Ready shelf', realName: 'Cache' }],
  edges: [...DAILY_STARTER.edges.filter((e) => !(e.from === 'kitchen' && e.to === 'storeroom')), { from: 'kitchen', to: 'shelf' }, { from: 'shelf', to: 'storeroom' }],
};

describe('practice puzzle', () => {
  it('is dated, numbered and marked as practice', () => {
    const p = practicePuzzle('2026-01-03');
    expect(p).toMatchObject({ date: '2026-01-03', number: 3, practice: true });
    expect(p.goals.length).toBeGreaterThan(0);
  });

  it('palette only offers buildings the starter can use', () => {
    expect(DAILY_PALETTE).toContain('cache');
    expect(DAILY_STARTER.nodes.some((n) => n.kind === 'client')).toBe(true);
  });

  it('the bare starter fails and a ready shelf passes, deterministically', () => {
    const bare = play(DAILY_STARTER);
    expect(bare.evaluation.passed).toBe(false);
    const good = play(withShelf);
    expect(good.evaluation.passed).toBe(true);
    expect(good.evaluation.stars).toBeGreaterThanOrEqual(1);
    expect(play(withShelf).result.summary).toEqual(good.result.summary);
  });
});

describe('puzzleFromServer', () => {
  const raw = (over: Partial<DailyIncidentPuzzle> = {}): DailyIncidentPuzzle => {
    const p = practicePuzzle('2026-05-20');
    return { date: p.date, number: p.number, title: 'T', brief: 'B', sim: p.sim, goals: p.goals, seed: 9, ...over };
  };
  it('accepts a well-formed puzzle', () => {
    expect(puzzleFromServer(raw())).toMatchObject({ title: 'T', seed: 9, practice: false });
  });
  it('rejects shapes the engine cannot play', () => {
    expect(puzzleFromServer(raw({ sim: null }))).toBeNull();
    expect(puzzleFromServer(raw({ goals: [] }))).toBeNull();
    expect(puzzleFromServer(raw({ goals: [{ nope: 1 }] }))).toBeNull();
  });
});

describe('practice notices', () => {
  it('says why in plain words and never invents a score', () => {
    expect(practiceNotice('guest')).toMatch(/Sign in/);
    expect(practiceNotice('offline')).toMatch(/cannot be posted/);
    expect(practiceReasonOf({ ok: false, reason: 'guest' })).toBe('guest');
    expect(practiceReasonOf({ ok: false, reason: 'not-found' })).toBe('not-found');
    expect(practiceReasonOf({ ok: false, reason: 'server-error' })).toBe('error');
    expect(practiceReasonOf({ ok: true, data: {} as DailyIncidentPuzzle })).toBeNull();
  });
  it('utcDate names the day the way the server does', () => {
    expect(utcDate(Date.UTC(2026, 4, 20, 23, 59))).toBe('2026-05-20');
  });
});

describe('the claim', () => {
  it('claims exactly what the engine computed', () => {
    const run = play(withShelf);
    const s = submissionOf('2026-05-20', run);
    expect(s.claimed).toEqual({ stars: run.evaluation.stars, costPerMonth: run.result.summary.costPerMonth, p99Ms: run.result.summary.p99Ms });
    expect(s.graph).toBe(run.graph);
  });
});

describe('submitView', () => {
  const ok = (data: Partial<DailyIncidentSubmitResponse>): CallResult<DailyIncidentSubmitResponse> => ({
    ok: true,
    data: { verified: { passed: true, stars: 2, costPerMonth: 100, p99Ms: 90, errorRate: 0 }, stored: true, rank: 3, ...data },
  });
  it('posted: rank in the message', () => {
    expect(submitView(ok({}))).toMatchObject({ kind: 'posted', rank: 3, message: expect.stringContaining('#3') });
  });
  it('an earlier better design stays', () => {
    expect(submitView(ok({ stored: false }))).toMatchObject({ kind: 'posted', message: expect.stringContaining('earlier design is better') });
  });
  it('no stars means no rank', () => {
    expect(submitView(ok({ rank: null, stored: false })).message).toMatch(/not on the leaderboard/);
  });
  it('422 with a verified result shows the server numbers', () => {
    const verified = { passed: true, stars: 1 as const, costPerMonth: 70, p99Ms: 150, errorRate: 0.001 };
    const v = submitView({ ok: false, reason: 'rejected', error: 'claimed result does not match', verified });
    expect(v).toMatchObject({ kind: 'differs', verified });
  });
  it('a rejection without numbers is a plain error', () => {
    expect(submitView({ ok: false, reason: 'rejected', error: 'invalid: graph' })).toMatchObject({ kind: 'error', message: 'invalid: graph' });
  });
  it('guest, offline, unauthorized and server errors read in plain words', () => {
    expect(submitView({ ok: false, reason: 'guest' })).toMatchObject({ kind: 'sign-in', message: 'Sign in to post your score.' });
    expect(submitView({ ok: false, reason: 'offline' }).kind).toBe('offline');
    expect(submitView({ ok: false, reason: 'unauthorized' }).kind).toBe('sign-in');
    expect(submitView({ ok: false, reason: 'server-error' }).kind).toBe('error');
  });
});

describe('leaderboardView', () => {
  const lb = (over: Partial<DailyIncidentLeaderboard>): DailyIncidentLeaderboard => ({ date: '2026-05-20', entries: [], me: null, ...over });
  const e = (rank: number, isMe = false) => ({ rank, displayName: `P${rank}`, stars: 3, costPerMonth: 100.4, p99Ms: 80.2, isMe });
  it('lists rows and finds my rank in the list', () => {
    const v = leaderboardView(lb({ entries: [e(1), e(2, true)] }));
    expect(v.myRank).toBe(2);
    expect(v.rows[1]).toMatchObject({ name: 'You', cost: '100 per month', p99: '80 ms' });
    expect(v.empty).toBe(false);
  });
  it('my rank below the list comes from `me`', () => {
    const v = leaderboardView(lb({ entries: [e(1)], me: e(51, true) }));
    expect(v.myRank).toBe(51);
    expect(v.me?.name).toBe('You');
  });
  it('empty board', () => {
    expect(leaderboardView(lb({})).empty).toBe(true);
  });
});

describe('share cells', () => {
  it('goalNear: a small miss is near, a big one is not, booleans never', () => {
    const g = { type: 'p99LatencyMs' as const, max: 200 };
    expect(goalNear({ goal: g, passed: false, actual: 220 })).toBe(true);
    expect(goalNear({ goal: g, passed: false, actual: 400 })).toBe(false);
    expect(goalNear({ goal: g, passed: true, actual: 100 })).toBe(false);
    expect(goalNear({ goal: { type: 'noSinglePointOfFailure' }, passed: false, actual: 1 })).toBe(false);
  });
  it('builds a payload with one pass/near/fail cell per goal, and no personal data', () => {
    const run = play(withShelf);
    const p = buildSharePayload(shareInputFor('2026-05-20', run, 3));
    expect(p.cells).toHaveLength(run.evaluation.results.length);
    expect(p.cells!.every((c) => ['pass', 'near', 'fail'].includes(c.result))).toBe(true);
    expect(p.title).toMatch(/^Incident #\d+$/);
    expect(p.text).not.toMatch(/@/);
    const bare = buildSharePayload(shareInputFor('2026-05-20', play(DAILY_STARTER)));
    expect(bare.cells!.some((c) => c.result !== 'pass')).toBe(true);
  });
});
