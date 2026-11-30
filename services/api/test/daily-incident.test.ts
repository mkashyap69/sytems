import { describe, expect, it } from 'vitest';
import {
  InMemoryIncidentRepository,
  claimMatches,
  compareScores,
  handleGetIncident,
  handleLeaderboard,
  handleSubmit,
  submissionDateAllowed,
  verifySubmission,
  type VerifiedResult,
} from '../src';
import { design, scenario } from './helpers';

const NOW = Date.UTC(2026, 4, 22, 12);
const DATE = '2026-05-22';
const U1 = 'user-1';
const U2 = 'user-2';
const U3 = 'user-3';

function repo() {
  const r = new InMemoryIncidentRepository();
  r.incidents.set(DATE, { date: DATE, scenario, seed: 4242 });
  r.names.set(U1, 'Ada');
  r.names.set(U2, 'Bo');
  return r;
}
const claimFrom = (v: VerifiedResult) => ({ stars: v.stars, costPerMonth: v.costPerMonth, p99Ms: v.p99Ms });
const submit = (r: InMemoryIncidentRepository, userId: string, graph: unknown, claimed: unknown, date = DATE) =>
  handleSubmit({ userId, body: { date, graph, claimed }, repo: r, now: NOW });

describe('verifySubmission', () => {
  it('is deterministic for the same seed', () => {
    const g = design(2, { cache: true, dbCap: 5000 });
    expect(verifySubmission(scenario, g, 7)).toEqual(verifySubmission(scenario, g, 7));
  });

  it('a sound design passes and an overloaded one fails', () => {
    const good = verifySubmission(scenario, design(2, { cache: true, dbCap: 5000 }), 1);
    expect(good.passed).toBe(true);
    expect(good.stars).toBeGreaterThanOrEqual(1);
    const bad = verifySubmission({ ...scenario, sim: { ...scenario.sim, traffic: { ...scenario.sim.traffic, readRps: 5000 } } }, design(1), 1);
    expect(bad.passed).toBe(false);
    expect(bad.stars).toBe(0);
  });
});

describe('claims', () => {
  const v: VerifiedResult = { passed: true, stars: 2, costPerMonth: 100, p99Ms: 50, errorRate: 0 };
  it('accepts exact and near matches, rejects others', () => {
    expect(claimMatches(claimFrom(v), v)).toBe(true);
    expect(claimMatches({ ...claimFrom(v), p99Ms: 50.5 }, v)).toBe(true);
    expect(claimMatches({ ...claimFrom(v), stars: 3 }, v)).toBe(false);
    expect(claimMatches({ ...claimFrom(v), costPerMonth: 90 }, v)).toBe(false);
    expect(claimMatches({ ...claimFrom(v), p99Ms: 20 }, v)).toBe(false);
  });
  it('ranks by stars, then cost, then p99', () => {
    const a = { stars: 3, costPerMonth: 200, p99Ms: 90 };
    expect(compareScores(a, { stars: 2, costPerMonth: 100, p99Ms: 10 })).toBeLessThan(0);
    expect(compareScores(a, { stars: 3, costPerMonth: 300, p99Ms: 10 })).toBeLessThan(0);
    expect(compareScores(a, { stars: 3, costPerMonth: 200, p99Ms: 100 })).toBeLessThan(0);
    expect(compareScores(a, a)).toBe(0);
  });
});

describe('POST submit', () => {
  const graph = design(2, { cache: true, dbCap: 5000 });
  const truth = verifySubmission(scenario, graph, 4242);

  it('stores an honest submission and reports its rank', async () => {
    const r = repo();
    const res = await submit(r, U1, graph, claimFrom(truth));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ stored: true, rank: 1 });
    expect(r.submissions.get(`${U1}|${DATE}`)).toMatchObject({ stars: truth.stars, attempts: 1 });
  });

  it('rejects a claim that does not match the verification and stores nothing', async () => {
    const r = repo();
    const res = await submit(r, U1, graph, { ...claimFrom(truth), stars: 3, costPerMonth: 1, p99Ms: 1 });
    expect(res.status).toBe(422);
    expect(r.submissions.size).toBe(0);
    expect((res.body as { verified: VerifiedResult }).verified.stars).toBe(truth.stars);
  });

  it('does not store a failing design', async () => {
    const r = repo();
    const bad = design(1);
    const worse = { ...scenario, sim: { ...scenario.sim, traffic: { ...scenario.sim.traffic, readRps: 6000 } } };
    r.incidents.set(DATE, { date: DATE, scenario: worse, seed: 4242 });
    const vw = verifySubmission(worse, bad, 4242);
    expect(vw.stars).toBe(0);
    const res = await submit(r, U1, bad, claimFrom(vw));
    expect(res).toMatchObject({ status: 200, body: { stored: false, rank: null } });
    expect(r.submissions.size).toBe(0);
  });

  it('keeps only the best verified result and counts attempts', async () => {
    const r = repo();
    const cheap = design(2, { cache: true, dbCap: 5000 });
    const dear = design(3, { cache: true, dbCap: 5000 });
    const vCheap = verifySubmission(scenario, cheap, 4242);
    const vDear = verifySubmission(scenario, dear, 4242);
    expect(vDear.costPerMonth).toBeGreaterThan(vCheap.costPerMonth);
    await submit(r, U1, dear, claimFrom(vDear));
    const better = await submit(r, U1, cheap, claimFrom(vCheap));
    expect(better.body).toMatchObject({ stored: true });
    const worse = await submit(r, U1, dear, claimFrom(vDear));
    expect(worse.body).toMatchObject({ stored: false, rank: 1 });
    expect(r.submissions.get(`${U1}|${DATE}`)).toMatchObject({ costPerMonth: vCheap.costPerMonth, attempts: 3 });
  });

  it('validates input, dates and unknown incidents', async () => {
    const r = repo();
    expect((await submit(r, U1, { nodes: [], edges: [] }, claimFrom(truth))).status).toBe(400);
    expect((await submit(r, U1, graph, { stars: 9 })).status).toBe(400);
    expect((await submit(r, U1, graph, claimFrom(truth), '2026-05-01')).status).toBe(400); // too old
    expect((await submit(r, U1, graph, claimFrom(truth), '2026-06-30')).status).toBe(400); // future
    r.incidents.clear();
    expect((await submit(r, U1, graph, claimFrom(truth))).status).toBe(404);
    expect(submissionDateAllowed('2026-05-21', NOW)).toBe(true);
  });

  it('reports a design that cannot be simulated as 422', async () => {
    const r = repo();
    const res = await handleSubmit({
      userId: U1,
      body: { date: DATE, graph, claimed: claimFrom(truth) },
      repo: r,
      now: NOW,
      verify: () => {
        throw new Error('boom');
      },
    });
    expect(res.status).toBe(422);
  });
});

describe('GET incident and leaderboard', () => {
  it('serves the puzzle with its number and seed', async () => {
    const r = repo();
    const res = await handleGetIncident({ date: null, repo: r, now: NOW });
    expect(res).toMatchObject({ status: 200, body: { date: DATE, number: 142, seed: 4242, title: 'Lunch rush' } });
    expect((await handleGetIncident({ date: '2026-05-23', repo: r, now: NOW })).status).toBe(404);
    expect((await handleGetIncident({ date: 'nope', repo: r, now: NOW })).status).toBe(400);
  });

  it('orders by stars, then cost, then p99, without leaking user ids', async () => {
    const r = repo();
    const base = { date: DATE, graph: design(1), claimed: { stars: 1, costPerMonth: 0, p99Ms: 0 }, errorRate: 0, attempts: 1 };
    await r.saveSubmission({ ...base, userId: U1, stars: 2, costPerMonth: 300, p99Ms: 40 });
    await r.saveSubmission({ ...base, userId: U2, stars: 3, costPerMonth: 500, p99Ms: 90 });
    await r.saveSubmission({ ...base, userId: U3, stars: 2, costPerMonth: 300, p99Ms: 30 });
    const res = await handleLeaderboard({ userId: U1, date: DATE, repo: r, now: NOW });
    expect(res.status).toBe(200);
    const body = (res as { body: { entries: { rank: number; displayName: string; isMe: boolean }[]; me: unknown } }).body;
    expect(body.entries.map((e) => e.displayName)).toEqual(['Bo', 'Anonymous citizen', 'Ada']);
    expect(body.entries.map((e) => e.isMe)).toEqual([false, false, true]);
    expect(JSON.stringify(body)).not.toMatch(/user-/);
    expect(body.me).toBeNull();
  });

  it('shows my own rank when I am outside the listed rows', async () => {
    const r = repo();
    const base = { date: DATE, graph: design(1), claimed: { stars: 1, costPerMonth: 0, p99Ms: 0 }, errorRate: 0, attempts: 1 };
    for (let i = 0; i < 60; i++) await r.saveSubmission({ ...base, userId: `p${i}`, stars: 3, costPerMonth: 100 + i, p99Ms: 10 });
    await r.saveSubmission({ ...base, userId: U1, stars: 1, costPerMonth: 900, p99Ms: 10 });
    const res = await handleLeaderboard({ userId: U1, date: DATE, repo: r, now: NOW });
    const body = (res as { body: { entries: unknown[]; me: { rank: number } } }).body;
    expect(body.entries).toHaveLength(50);
    expect(body.me?.rank).toBe(61);
  });
});
