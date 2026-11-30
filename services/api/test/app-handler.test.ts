import { describe, expect, it } from 'vitest';
import { InMemoryIncidentRepository, InMemoryLeagueRepository, InMemoryRepository, createApiRequestHandler, leagueWeekStart } from '../src';
import { design, scenario } from './helpers';
import { verifySubmission } from '../src';

const NOW = Date.UTC(2026, 4, 20, 10); // Wednesday
const UID = '00000000-0000-4000-8000-0000000000aa';

function setup() {
  const repo = new InMemoryRepository();
  const league = new InMemoryLeagueRepository();
  const incidents = new InMemoryIncidentRepository();
  incidents.incidents.set('2026-05-20', { date: '2026-05-20', scenario, seed: 9 });
  const handle = createApiRequestHandler({
    repo,
    league,
    incidents,
    now: () => NOW,
    authenticate: async (a) => (a === 'Bearer good' ? UID : null),
  });
  const call = (method: string, path: string, body?: unknown, auth = 'Bearer good') =>
    handle(
      new Request(`http://x/functions/v1${path}`, {
        method,
        headers: { authorization: auth, ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  return { repo, league, incidents, call };
}

describe('api router', () => {
  it('requires auth on every route', async () => {
    const { call } = setup();
    for (const [m, p] of [['GET', '/league'], ['POST', '/league/opt'], ['GET', '/daily-incident/today'], ['POST', '/daily-incident/submit'], ['GET', '/daily-incident/leaderboard'], ['POST', '/sync'], ['GET', '/sync/events']] as const) {
      expect((await call(m, p, m === 'POST' ? {} : undefined, 'Bearer bad')).status, `${m} ${p}`).toBe(401);
    }
  });

  it('rejects wrong methods and unknown paths', async () => {
    const { call } = setup();
    expect((await call('POST', '/league', {})).status).toBe(405);
    expect((await call('GET', '/daily-incident/submit')).status).toBe(405);
    expect((await call('GET', '/nope')).status).toBe(404);
  });

  it('league: opt in, GET standings', async () => {
    const { call } = setup();
    expect((await call('GET', '/league')).status).toBe(200);
    expect(await (await call('GET', '/league')).json()).toMatchObject({ optedIn: false });
    expect(await (await call('POST', '/league/opt', { optIn: true })).json()).toEqual({ optedIn: true });
    const body = await (await call('GET', '/league')).json();
    expect(body).toMatchObject({ optedIn: true, tierName: 'Localhost', weekStart: leagueWeekStart(NOW) });
    expect(body.standings).toHaveLength(1);
  });

  it('sync accepts shop and capstone fields, and refreshes the member XP from stored events', async () => {
    const { call, league } = setup();
    await call('POST', '/league/opt', { optIn: true });
    const ev = {
      id: '11111111-1111-4111-8111-111111111111',
      at: NOW - 3_600_000,
      type: 'LevelCompleted',
      levelId: 'w1.boss',
      stars: 3,
      xp: 80,
      capstone: true,
      hard: true,
    };
    const shop = { id: '22222222-2222-4222-8222-222222222222', at: NOW, type: 'ShopPurchased', itemId: 'hat.beret' };
    const res = await (await call('POST', '/sync', { events: [ev, shop] })).json();
    expect(res.accepted).toHaveLength(2);
    expect(res.state.levels['w1.boss']).toMatchObject({ capstone: true, hard: true });
    expect(res.state.achievements['capstone-1']).toBeDefined();
    expect(league.members[0]!.weeklyXp).toBe(80);
  });

  it('daily incident: today, submit, leaderboard', async () => {
    const { call } = setup();
    const today = await (await call('GET', '/daily-incident/today')).json();
    expect(today).toMatchObject({ date: '2026-05-20', seed: 9 });
    const graph = design(2, { cache: true, dbCap: 5000 });
    const v = verifySubmission(scenario, graph, today.seed);
    const claimed = { stars: v.stars, costPerMonth: v.costPerMonth, p99Ms: v.p99Ms };
    expect((await call('POST', '/daily-incident/submit', { date: today.date, graph, claimed: { ...claimed, stars: (v.stars % 3) + 1 } })).status).toBe(422);
    const ok = await call('POST', '/daily-incident/submit', { date: today.date, graph, claimed });
    expect(ok.status).toBe(200);
    const lb = await (await call('GET', '/daily-incident/leaderboard?date=2026-05-20')).json();
    expect(lb.entries).toHaveLength(1);
    expect(lb.entries[0]).toMatchObject({ rank: 1, isMe: true });
    expect(JSON.stringify(lb)).not.toContain(UID);
  });
});
