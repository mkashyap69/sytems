import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@stackopolis/game-core';
import {
  COHORT_SIZE,
  InMemoryLeagueRepository,
  InMemoryRepository,
  assignWeek,
  handleGetLeague,
  handleLeagueOpt,
  leagueWeekStart,
  movers,
  placePlayer,
  planCohorts,
  refreshMemberXp,
  runLeagueWeekly,
  settleCohort,
  settleWeek,
} from '../src';

const MON = Date.UTC(2025, 0, 13); // Monday 2025-01-13
const WEEK = '2025-01-13';
const PREV = '2025-01-06';
const at = (day: number, hour = 10) => MON + day * 86_400_000 + hour * 3_600_000;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const levelEvent = (when: number, xp: number): GameEvent => ({ id: uuid(), at: when, type: 'LevelCompleted', levelId: `L${n}`, stars: 3, xp });
const onboard = (when: number, tz: string | number): GameEvent => ({ id: uuid(), at: when, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz });

describe('league week', () => {
  it('rolls over on Monday 12:00 UTC', () => {
    expect(leagueWeekStart(Date.UTC(2025, 0, 13, 11, 59))).toBe(PREV);
    expect(leagueWeekStart(Date.UTC(2025, 0, 13, 12, 0))).toBe(WEEK);
    expect(leagueWeekStart(Date.UTC(2025, 0, 19, 23, 59))).toBe(WEEK);
  });
});

describe('planCohorts', () => {
  const players = (count: number, tier = 1) => Array.from({ length: count }, (_, i) => ({ userId: `u${String(i).padStart(3, '0')}`, tier, prevXp: i }));

  it('makes balanced cohorts of about 30', () => {
    const plans = planCohorts(players(61));
    expect(plans.map((p) => p.userIds.length)).toEqual([20, 20, 21]);
    expect(planCohorts(players(30)).map((p) => p.userIds.length)).toEqual([30]);
    expect(planCohorts(players(31)).map((p) => p.userIds.length)).toEqual([15, 16]);
    for (const p of plans) expect(p.userIds.length).toBeLessThanOrEqual(COHORT_SIZE);
  });

  it('keeps tiers apart, puts each player once, and groups similar activity', () => {
    const mixed = [...players(40, 1), ...players(5, 2).map((p) => ({ ...p, userId: 'x' + p.userId }))];
    const plans = planCohorts(mixed);
    const all = plans.flatMap((p) => p.userIds);
    expect(new Set(all).size).toBe(45);
    expect(plans.filter((p) => p.tier === 2)).toHaveLength(1);
    const t1 = plans.filter((p) => p.tier === 1);
    // sorted by prior XP desc: the first cohort holds the most active players
    expect(t1[0]!.userIds).toContain('u039');
    expect(t1[1]!.userIds).toContain('u000');
  });

  it('is deterministic and empty for no players', () => {
    expect(planCohorts(players(50))).toEqual(planCohorts([...players(50)].reverse()));
    expect(planCohorts([])).toEqual([]);
  });
});

describe('settleCohort', () => {
  const members = (xps: number[]) => xps.map((weeklyXp, i) => ({ userId: `u${String(i).padStart(2, '0')}`, weeklyXp }));
  const by = (r: ReturnType<typeof settleCohort>, o: string) => r.filter((x) => x.outcome === o).map((x) => x.userId);

  it('promotes the top 5 and demotes the bottom 5 of a full cohort', () => {
    const r = settleCohort(members(Array.from({ length: 30 }, (_, i) => 300 - i * 10)), 3);
    expect(by(r, 'promoted')).toEqual(['u00', 'u01', 'u02', 'u03', 'u04']);
    expect(by(r, 'demoted')).toEqual(['u25', 'u26', 'u27', 'u28', 'u29']);
    expect(r.find((x) => x.userId === 'u00')).toMatchObject({ rank: 1, newTier: 4 });
    expect(r.find((x) => x.userId === 'u29')).toMatchObject({ rank: 30, newTier: 2 });
    expect(r.find((x) => x.userId === 'u10')).toMatchObject({ outcome: 'stayed', newTier: 3 });
  });

  it('scales down for small cohorts so nobody is both', () => {
    expect(movers(6)).toEqual({ up: 2, down: 2 });
    expect(movers(2)).toEqual({ up: 0, down: 0 });
    const r = settleCohort(members([5, 4, 3, 2, 1, 0]), 2);
    expect(by(r, 'promoted')).toEqual(['u00', 'u01']);
    expect(by(r, 'demoted')).toEqual(['u04', 'u05']);
  });

  it('players with zero XP never promote', () => {
    const r = settleCohort(members([0, 0, 0, 0, 0, 0]), 2);
    expect(by(r, 'promoted')).toEqual([]);
  });

  it('top tier cannot promote and bottom tier cannot demote', () => {
    const xps = Array.from({ length: 30 }, (_, i) => 100 - i);
    expect(by(settleCohort(members(xps), 7), 'promoted')).toEqual([]);
    expect(by(settleCohort(members(xps), 7), 'demoted')).toHaveLength(5);
    expect(by(settleCohort(members(xps), 1), 'demoted')).toEqual([]);
    expect(by(settleCohort(members(xps), 1), 'promoted')).toHaveLength(5);
  });

  it('breaks ties by user id', () => {
    const r = settleCohort(members(Array(30).fill(10)), 3);
    expect(by(r, 'promoted')).toEqual(['u00', 'u01', 'u02', 'u03', 'u04']);
  });
});

describe('weekly job on in-memory repositories', () => {
  async function world(count: number) {
    const league = new InMemoryLeagueRepository();
    const events = new InMemoryRepository();
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = `p${String(i).padStart(2, '0')}`;
      ids.push(id);
      await league.setOptIn(id, true);
      league.names.set(id, `Player ${i}`);
      // everyone earns a different amount in the previous week: p00 the most
      await events.insertEvents(id, [onboard(at(-8), 0), levelEvent(at(-6), 200 - i * 5)], at(-6));
    }
    return { league, events, ids };
  }

  it('assigns last week, settles it from events, and places everyone this week', async () => {
    const { league, events, ids } = await world(30);
    await assignWeek(league, PREV);
    expect(league.cohorts).toHaveLength(1);
    const now = Date.UTC(2025, 0, 13, 13);
    const out = await runLeagueWeekly({ league, events, now });
    expect(out).toMatchObject({ settledWeek: PREV, assignedWeek: WEEK });
    expect(out.settled).toMatchObject({ cohorts: 1, promoted: 5, demoted: 0 }); // everyone is in tier 1: nobody demotes
    // top 5 by XP moved up to tier 2, the rest stayed in 1
    expect([...league.players].filter(([, t]) => t === 2).map(([u]) => u).sort()).toEqual(ids.slice(0, 5));
    expect(league.cohorts.find((c) => c.weekStart === PREV)!.status).toBe('settled');
    expect(league.cohorts.filter((c) => c.weekStart === WEEK).map((c) => [c.tier, league.members.filter((m) => m.leagueId === c.id).length]).sort()).toEqual([
      [1, 25],
      [2, 5],
    ]);
  });

  it('is idempotent: a second run changes nothing', async () => {
    const { league, events } = await world(12);
    await assignWeek(league, PREV);
    const now = Date.UTC(2025, 0, 13, 13);
    await runLeagueWeekly({ league, events, now });
    const snapshot = JSON.stringify([league.players, league.cohorts, league.members]);
    const again = await runLeagueWeekly({ league, events, now });
    expect(again.settled.cohorts).toBe(0);
    expect(again.assigned.players).toBe(0);
    expect(JSON.stringify([league.players, league.cohorts, league.members])).toBe(snapshot);
  });

  it('settleWeek records final rank and outcome', async () => {
    const { league, events } = await world(9);
    await assignWeek(league, PREV);
    for (const m of league.members) await league.setWeeklyXp(m.userId, PREV, Number(m.userId.slice(1)) === 0 ? 0 : 50 - Number(m.userId.slice(1)));
    void events;
    const res = await settleWeek(league, PREV);
    expect(res).toMatchObject({ cohorts: 1, promoted: 3, demoted: 0 });
    expect(league.members.find((m) => m.userId === 'p00')).toMatchObject({ finalRank: 9, outcome: 'stayed' });
  });
});

describe('GET /league and opt-in', () => {
  const now = at(2); // Wednesday 2025-01-15 10:00 UTC

  it('returns not-opted-in for a player who has not joined', async () => {
    const res = await handleGetLeague({ userId: 'a', league: new InMemoryLeagueRepository(), events: new InMemoryRepository(), now });
    expect(res.body).toMatchObject({ optedIn: false, standings: [], me: null });
  });

  it('opting in places the player; XP comes from synced events, in their own week', async () => {
    const league = new InMemoryLeagueRepository();
    const events = new InMemoryRepository();
    league.names.set('a', 'Ada');
    league.names.set('b', 'Bo');
    expect((await handleLeagueOpt({ userId: 'a', body: { optIn: true }, league, now })).body).toEqual({ optedIn: true });
    await handleLeagueOpt({ userId: 'b', body: { optIn: true }, league, now });
    // Ada earns 80 this week (Monday and Tuesday); the 500 XP last Sunday does not count.
    await events.insertEvents('a', [onboard(at(-8), 0), levelEvent(at(-1), 500), levelEvent(at(0), 30), levelEvent(at(1), 50)], now);
    await events.insertEvents('b', [onboard(at(-8), 0), levelEvent(at(1), 40)], now);
    await refreshMemberXp({ league, events }, 'b', now);
    const res = await handleGetLeague({ userId: 'a', league, events, now });
    expect(res.body).toMatchObject({ optedIn: true, weekStart: WEEK, tier: 1, tierName: 'Localhost', me: { rank: 1, weeklyXp: 80 } });
    expect(res.body.standings.map((s) => [s.displayName, s.weeklyXp, s.isMe])).toEqual([
      ['Ada', 80, true],
      ['Bo', 40, false],
    ]);
  });

  it('never exposes other players ids or a client-supplied total', async () => {
    const league = new InMemoryLeagueRepository();
    const events = new InMemoryRepository();
    await handleLeagueOpt({ userId: 'secret-user-id', body: { optIn: true }, league, now });
    await handleLeagueOpt({ userId: 'me', body: { optIn: true }, league, now });
    const res = await handleGetLeague({ userId: 'me', league, events, now });
    expect(JSON.stringify(res.body)).not.toContain('secret-user-id');
    expect(res.body.standings.find((s) => !s.isMe)!.displayName).toBe('Anonymous citizen');
  });

  it('late joiners fill open cohorts, then start a new one', async () => {
    const league = new InMemoryLeagueRepository();
    for (let i = 0; i < COHORT_SIZE + 1; i++) {
      await league.setOptIn(`u${i}`, true);
      await placePlayer(league, `u${i}`, WEEK);
    }
    expect(league.cohorts).toHaveLength(2);
    expect(league.members.filter((m) => m.leagueId === league.cohorts[0]!.id)).toHaveLength(COHORT_SIZE);
  });

  it('opting out removes the player; bad bodies are rejected', async () => {
    const league = new InMemoryLeagueRepository();
    await handleLeagueOpt({ userId: 'a', body: { optIn: true }, league, now });
    await handleLeagueOpt({ userId: 'a', body: { optIn: false }, league, now });
    expect(await league.getPlayer('a')).toBeNull();
    expect((await handleLeagueOpt({ userId: 'a', body: { optIn: 'yes' }, league, now })).status).toBe(400);
  });
});
