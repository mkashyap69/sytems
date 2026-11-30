import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStorage } from '../src';
import type { Account, Clock } from '../src';
import { initialState } from '@stackopolis/game-core';

const account: Account = { userId: 'u1', getToken: async () => 'tok' };

interface Call {
  url: string;
  method: string;
  auth: string | null;
  body: unknown;
}

function setup(responses: (Response | 'network')[]) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const clock: Clock = { now: () => 0, sleep: async (ms) => void sleeps.push(ms) };
  const fetchFake = (async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = responses.shift();
    if (r === 'network') throw new TypeError('offline');
    return r ?? new Response('{}', { status: 500 });
  }) as unknown as typeof fetch;
  const client = new ApiClient({ baseUrl: 'http://api', storage: new MemoryStorage(), fetch: fetchFake, clock });
  return { client, calls, sleeps };
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const status = (code: number, body: unknown = {}) => new Response(JSON.stringify(body), { status: code });

const league = { optedIn: true, weekStart: '2026-05-18', tier: 1, tierName: 'Localhost', standings: [], me: null, promoteCount: 0, demoteCount: 0 };
const graph = { nodes: [], edges: [] };
const claimed = { stars: 2, costPerMonth: 100, p99Ms: 50 };

describe('league and daily incident calls', () => {
  it('are guest-safe: no network without an account', async () => {
    const { client, calls } = setup([]);
    expect(await client.getLeague()).toEqual({ ok: false, reason: 'guest' });
    expect(await client.submitDailyIncident({ date: '2026-05-20', graph, claimed })).toEqual({ ok: false, reason: 'guest' });
    expect(calls).toHaveLength(0);
  });

  it('getLeague sends the bearer token to /league', async () => {
    const { client, calls } = setup([ok(league)]);
    client.setAccount(account);
    const r = await client.getLeague();
    expect(r).toEqual({ ok: true, data: league });
    expect(calls[0]).toMatchObject({ url: 'http://api/league', method: 'GET', auth: 'Bearer tok' });
  });

  it('setLeagueOptIn posts the flag', async () => {
    const { client, calls } = setup([ok({ optedIn: false })]);
    client.setAccount(account);
    expect(await client.setLeagueOptIn(false)).toEqual({ ok: true, data: { optedIn: false } });
    expect(calls[0]).toMatchObject({ url: 'http://api/league/opt', method: 'POST', body: { optIn: false } });
  });

  it('getDailyIncident and the leaderboard pass the date', async () => {
    const { client, calls } = setup([ok({ date: '2026-05-20' }), ok({ date: '2026-05-20', entries: [], me: null })]);
    client.setAccount(account);
    await client.getDailyIncident('2026-05-20');
    await client.getDailyIncidentLeaderboard('2026-05-20');
    expect(calls.map((c) => c.url)).toEqual([
      'http://api/daily-incident/today?date=2026-05-20',
      'http://api/daily-incident/leaderboard?date=2026-05-20',
    ]);
  });

  it('retries network errors and 5xx with backoff, then succeeds', async () => {
    const { client, calls, sleeps } = setup(['network', status(503), ok(league)]);
    client.setAccount(account);
    expect((await client.getLeague()).ok).toBe(true);
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('gives up after the retry budget: offline vs server-error', async () => {
    const off = setup(Array(5).fill('network'));
    off.client.setAccount(account);
    expect(await off.client.getLeague()).toEqual({ ok: false, reason: 'offline' });
    expect(off.calls).toHaveLength(5);
    const bad = setup(Array(5).fill(0).map(() => status(500)));
    bad.client.setAccount(account);
    expect(await bad.client.getLeague()).toEqual({ ok: false, reason: 'server-error' });
  });

  it('401 is unauthorized and not retried', async () => {
    const { client, calls } = setup([status(401)]);
    client.setAccount(account);
    expect(await client.getLeague()).toEqual({ ok: false, reason: 'unauthorized' });
    expect(calls).toHaveLength(1);
  });

  it('404 maps to not-found without retry', async () => {
    const { client, calls } = setup([status(404, { error: 'no incident for that date' })]);
    client.setAccount(account);
    expect(await client.getDailyIncident('2030-01-01')).toEqual({ ok: false, reason: 'not-found', error: 'no incident for that date' });
    expect(calls).toHaveLength(1);
  });

  it('submit returns the verified result when the server rejects the claim', async () => {
    const verified = { passed: true, stars: 1, costPerMonth: 120, p99Ms: 60, errorRate: 0 };
    const { client, calls } = setup([status(422, { error: 'claimed result does not match the verified result', verified })]);
    client.setAccount(account);
    const r = await client.submitDailyIncident({ date: '2026-05-20', graph, claimed });
    expect(r).toMatchObject({ ok: false, reason: 'rejected', verified });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'POST', url: 'http://api/daily-incident/submit', body: { date: '2026-05-20', claimed } });
  });

  it('submit success returns the stored flag and rank', async () => {
    const body = { verified: { passed: true, stars: 2, costPerMonth: 100, p99Ms: 50, errorRate: 0 }, stored: true, rank: 3 };
    const { client } = setup([ok(body)]);
    client.setAccount(account);
    expect(await client.submitDailyIncident({ date: '2026-05-20', graph, claimed })).toEqual({ ok: true, data: body });
  });

  it('getState fills new fields of an older cached server state', async () => {
    const storage = new MemoryStorage();
    const { inventory, achievements, counters, ...old } = initialState();
    void inventory; void achievements; void counters;
    await storage.setItem('stackopolis:sync', JSON.stringify({ outbox: [], server: old, userId: null, rejected: [] }));
    const client = new ApiClient({ baseUrl: 'http://api', storage });
    const s = await client.getState();
    expect(s.inventory).toEqual({});
    expect(s.achievements).toEqual({});
  });
});
