import type { PGlite } from '@electric-sql/pglite';
import type { GameEvent } from '@stackopolis/game-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { InMemoryLeagueRepository, InMemoryRepository, PgEventRepository, PgIncidentRepository, PgLeagueRepository, assignWeek, runLeagueWeekly } from '../src';
import { addUsers, migratedDb, uid } from './pg-helpers';

const [U1, U2, U3] = [uid(11), uid(12), uid(13)] as const;
const WEEK = '2025-01-13';

let db: PGlite;
let cohortA: string;
let cohortB: string;

beforeAll(async () => {
  db = await migratedDb();
  await addUsers(db, [U1, U2, U3]);
  await db.exec(`update profiles set display_name = 'Ada' where user_id = '${U1}';
                 update profiles set display_name = 'Bo' where user_id = '${U2}'`);
  await db.exec(`insert into league_players (user_id) values ('${U1}'), ('${U2}'), ('${U3}')`);
  const a = await db.query<{ id: string }>(`insert into leagues (tier, week_start, cohort_no) values (1, '${WEEK}', 1) returning id`);
  const b = await db.query<{ id: string }>(`insert into leagues (tier, week_start, cohort_no) values (1, '${WEEK}', 2) returning id`);
  cohortA = a.rows[0]!.id;
  cohortB = b.rows[0]!.id;
  await db.exec(`insert into league_members (league_id, user_id, week_start, weekly_xp) values
    ('${cohortA}', '${U1}', '${WEEK}', 80), ('${cohortA}', '${U2}', '${WEEK}', 120), ('${cohortB}', '${U3}', '${WEEK}', 999)`);
});

describe('leagues schema', () => {
  it('has the seven tiers from the docs', async () => {
    const r = await db.query<{ name: string }>('select name from league_tiers order by tier');
    expect(r.rows.map((x) => x.name)).toEqual(['Localhost', 'LAN', 'Metro', 'Region', 'Continent', 'Global', 'Planet-Scale']);
  });

  it('a player is in at most one cohort per week, and cohort numbers are unique per tier and week', async () => {
    await expect(db.exec(`insert into league_members (league_id, user_id, week_start) values ('${cohortB}', '${U1}', '${WEEK}')`)).rejects.toThrow(/duplicate key/);
    await expect(db.exec(`insert into leagues (tier, week_start, cohort_no) values (1, '${WEEK}', 1)`)).rejects.toThrow(/duplicate key/);
    await expect(db.exec(`insert into league_members (league_id, user_id, week_start, weekly_xp) values ('${cohortB}', '${U2}', '2025-01-20', -1)`)).rejects.toThrow(/check/);
  });

  it('tiers are bounded and a player cannot sit in an unknown tier', async () => {
    await expect(db.exec(`insert into league_tiers (tier, name) values (8, 'Moon')`)).rejects.toThrow(/check/);
    await expect(db.exec(`update league_players set tier = 9 where user_id = '${U1}'`)).rejects.toThrow(/foreign key/);
  });
});

describe('PgLeagueRepository against the real SQL', () => {
  it('reads standings with display names (empty for players without one), memberships and the week XP map', async () => {
    const repo = new PgLeagueRepository(db);
    const rows = (await repo.listStandings(cohortA)).sort((a, b) => b.weeklyXp - a.weeklyXp);
    expect(rows).toEqual([
      { userId: U2, displayName: 'Bo', weeklyXp: 120 },
      { userId: U1, displayName: 'Ada', weeklyXp: 80 },
    ]);
    expect((await repo.listStandings(cohortB))[0]).toEqual({ userId: U3, displayName: '', weeklyXp: 999 });
    expect(await repo.getMembership(U1, WEEK)).toEqual({ leagueId: cohortA, tier: 1, status: 'open' });
    expect(await repo.getMembership(U1, '2025-01-20')).toBeNull();
    expect(await repo.listWeekXp(WEEK)).toEqual(new Map([[U1, 80], [U2, 120], [U3, 999]]));
    expect((await repo.listOpenMembers(WEEK)).map((m) => [m.userId, m.tier, m.weeklyXp]).sort()).toEqual([[U1, 1, 80], [U2, 1, 120], [U3, 1, 999]]);
  });

  it('opt in is idempotent, opt out removes the row; getPlayer and listPlayers read tiers', async () => {
    const repo = new PgLeagueRepository(db);
    await addUsers(db, [uid(14)]);
    expect(await repo.getPlayer(uid(14))).toBeNull();
    await repo.setOptIn(uid(14), true);
    await repo.setOptIn(uid(14), true);
    expect(await repo.getPlayer(uid(14))).toEqual({ userId: uid(14), tier: 1 });
    expect((await repo.listPlayers()).map((p) => p.userId)).toContain(uid(14));
    await repo.setOptIn(uid(14), false);
    expect(await repo.getPlayer(uid(14))).toBeNull();
  });

  it('setWeeklyXp floors and clamps at zero; cohort helpers count members and numbers', async () => {
    const repo = new PgLeagueRepository(db);
    await repo.setWeeklyXp(U1, WEEK, 81.9);
    expect((await repo.listWeekXp(WEEK)).get(U1)).toBe(81);
    await repo.setWeeklyXp(U1, WEEK, -5);
    expect((await repo.listWeekXp(WEEK)).get(U1)).toBe(0);
    await repo.setWeeklyXp(U1, WEEK, 80);
    expect(await repo.nextCohortNo(WEEK, 1)).toBe(3);
    expect(await repo.nextCohortNo(WEEK, 2)).toBe(1);
    expect(await repo.findOpenCohort(WEEK, 1, 2)).toBe(cohortB); // A is full at 2, B has one member
    expect(await repo.findOpenCohort(WEEK, 1, 1)).toBeNull();
    expect(await repo.findOpenCohort(WEEK, 2, 30)).toBeNull();
  });

  it('createCohort makes the cohort and its members in one step; a bad member leaves nothing behind', async () => {
    const repo = new PgLeagueRepository(db);
    await addUsers(db, [uid(15), uid(16)]);
    const id = await repo.createCohort('2025-01-20', 2, 1, [uid(15), uid(16)]);
    expect((await repo.listStandings(id)).map((s) => s.userId).sort()).toEqual([uid(15), uid(16)]);
    await repo.addMember(cohortB, uid(15), WEEK);
    await expect(repo.createCohort('2025-01-20', 2, 2, ['ghost'])).rejects.toThrow(/foreign key/);
    expect(await repo.nextCohortNo('2025-01-20', 2)).toBe(2);
    expect(await repo.createCohort('2025-01-27', 1, 1, [])).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('applySettlement records rank and outcome, moves tiers and closes the cohort', async () => {
    const repo = new PgLeagueRepository(db);
    await repo.applySettlement(WEEK, [
      { leagueId: cohortA, userId: U2, weeklyXp: 120, rank: 1, outcome: 'promoted', newTier: 2 },
      { leagueId: cohortA, userId: U1, weeklyXp: 80, rank: 2, outcome: 'stayed', newTier: 1 },
    ]);
    const m = await db.query<{ user_id: string; final_rank: number; outcome: string }>(`select user_id, final_rank, outcome from league_members where league_id = $1 order by final_rank`, [cohortA]);
    expect(m.rows).toEqual([{ user_id: U2, final_rank: 1, outcome: 'promoted' }, { user_id: U1, final_rank: 2, outcome: 'stayed' }]);
    expect((await repo.getPlayer(U2))!.tier).toBe(2);
    expect((await repo.getMembership(U1, WEEK))!.status).toBe('settled');
    expect((await repo.getMembership(U3, WEEK))!.status).toBe('open');
    expect((await repo.listOpenMembers(WEEK)).map((x) => x.userId).sort()).toEqual([U3, uid(15)]); // cohort B (opened above) is untouched
  });

  it('the weekly job gives the same result on Postgres as on the in-memory repositories, and is idempotent', async () => {
    const MON = Date.UTC(2025, 0, 13);
    const PREV = '2025-01-06';
    const ids = Array.from({ length: 12 }, (_, i) => `w${String(i).padStart(2, '0')}AbCdEfGhIjKlMnOpQrSt`);
    const mem = { league: new InMemoryLeagueRepository(), events: new InMemoryRepository() };
    const pgdb = await migratedDb();
    const pg = { league: new PgLeagueRepository(pgdb), events: new PgEventRepository(pgdb) };
    await addUsers(pgdb, ids);
    let n = 0;
    const eid = () => `55555555-5555-4555-8555-${String(++n).padStart(12, '0')}`;
    for (const [i, id] of ids.entries()) {
      const evs = [
        { id: eid(), at: MON - 8 * 86_400_000, type: 'OnboardingCompleted', dailyGoalMinutes: 10, tz: 0 },
        { id: eid(), at: MON - 6 * 86_400_000, type: 'LevelCompleted', levelId: `L${i}`, stars: 3, xp: 200 - i * 5 },
      ] as GameEvent[];
      for (const r of [mem, pg]) {
        await r.league.setOptIn(id, true);
        await r.events.insertEvents(id, evs, MON);
      }
    }
    for (const r of [mem, pg]) await assignWeek(r.league, PREV);
    const now = Date.UTC(2025, 0, 13, 13);
    const outMem = await runLeagueWeekly({ ...mem, now });
    const outPg = await runLeagueWeekly({ ...pg, now });
    expect(outPg).toEqual(outMem);
    expect(outPg.settled.cohorts).toBe(1);
    const tiers = async (r: { league: PgLeagueRepository | InMemoryLeagueRepository }) => (await r.league.listPlayers()).map((p) => [p.userId, p.tier]).sort();
    expect(await tiers(pg)).toEqual(await tiers(mem));
    const again = await runLeagueWeekly({ ...pg, now });
    expect(again.settled.cohorts).toBe(0);
    expect(again.assigned.players).toBe(0);
    expect(await tiers(pg)).toEqual(await tiers(mem));
  });
});

describe('daily incident schema and PgIncidentRepository', () => {
  const D = '2026-05-22';
  const scenario = { title: 'x' } as never;
  beforeAll(async () => {
    await db.query(`insert into daily_incidents (date, scenario, seed) values ($1, '{"title":"x"}', 42)`, [D]);
    await db.query(
      `insert into daily_incident_submissions (user_id, date, graph, claimed, stars, cost_per_month, p99_ms, error_rate)
       values ($1, $3, '{}', '{}', 3, 100, 20, 0), ($2, $3, '{}', '{}', 2, 90, 30, 0)`,
      [U1, U2, D],
    );
  });

  it('one row per user and date; stars are bounded', async () => {
    await expect(
      db.query(`insert into daily_incident_submissions (user_id, date, graph, claimed, stars, cost_per_month, p99_ms, error_rate) values ($1, $2, '{}', '{}', 3, 1, 1, 0)`, [U1, D]),
    ).rejects.toThrow(/duplicate key/);
    await expect(
      db.query(`insert into daily_incident_submissions (user_id, date, graph, claimed, stars, cost_per_month, p99_ms, error_rate) values ($1, $2, '{}', '{}', 4, 1, 1, 0)`, [U3, D]),
    ).rejects.toThrow(/check/);
  });

  it('the leaderboard order (stars desc, cost asc, p99 asc) matches the index columns', async () => {
    const r = await db.query<{ user_id: string }>(
      `select user_id from daily_incident_submissions where date = $1 order by stars desc, cost_per_month, p99_ms`,
      [D],
    );
    expect(r.rows.map((x) => x.user_id)).toEqual([U1, U2]);
  });

  it('reads the incident (date as YYYY-MM-DD), upserts submissions and counts attempts', async () => {
    const repo = new PgIncidentRepository(db);
    expect(await repo.getIncident(D)).toEqual({ date: D, scenario, seed: 42 });
    expect(await repo.getIncident('2026-05-23')).toBeNull();
    const g = { nodes: [], edges: [] } as never;
    const c = { stars: 3 } as never;
    expect(await repo.getSubmission(U3, D)).toBeNull();
    await repo.saveSubmission({ userId: U3, date: D, graph: g, claimed: c, stars: 1, costPerMonth: 120.5, p99Ms: 40, errorRate: 0.01, attempts: 1 });
    await repo.saveSubmission({ userId: U3, date: D, graph: g, claimed: c, stars: 2, costPerMonth: 95.25, p99Ms: 35, errorRate: 0, attempts: 2 });
    expect(await repo.getSubmission(U3, D)).toEqual({ userId: U3, date: D, graph: g, claimed: c, stars: 2, costPerMonth: 95.25, p99Ms: 35, errorRate: 0, attempts: 2 });
  });

  it('ranks the leaderboard with display names and counts how many are ahead', async () => {
    const repo = new PgIncidentRepository(db);
    const top = await repo.top(D, 10);
    expect(top).toEqual([
      { userId: U1, displayName: 'Ada', stars: 3, costPerMonth: 100, p99Ms: 20 },
      { userId: U3, displayName: '', stars: 2, costPerMonth: 95.25, p99Ms: 35 },
      { userId: U2, displayName: 'Bo', stars: 2, costPerMonth: 90, p99Ms: 30 },
    ].sort((a, b) => b.stars - a.stars || a.costPerMonth - b.costPerMonth));
    expect((await repo.top(D, 2)).map((r) => r.userId)).toEqual([U1, U2]);
    expect(await repo.countAhead(D, { stars: 3, costPerMonth: 100, p99Ms: 20 })).toBe(0);
    expect(await repo.countAhead(D, { stars: 2, costPerMonth: 95.25, p99Ms: 35 })).toBe(2); // U1 (more stars) and U2 (cheaper)
    expect(await repo.countAhead(D, { stars: 2, costPerMonth: 90, p99Ms: 31 })).toBe(2); // U1 (more stars) and U2 (same cost, faster p99)
    expect(await repo.countAhead(D, { stars: 1, costPerMonth: 1, p99Ms: 1 })).toBe(3);
  });

  it('a star-less submission is stored but never ranked', async () => {
    const repo = new PgIncidentRepository(db);
    await addUsers(db, [uid(17)]);
    await repo.saveSubmission({ userId: uid(17), date: D, graph: {} as never, claimed: {} as never, stars: 0, costPerMonth: 1, p99Ms: 1, errorRate: 0, attempts: 1 });
    expect((await repo.top(D, 10)).map((r) => r.userId)).not.toContain(uid(17));
    expect(await repo.countAhead(D, { stars: 1, costPerMonth: 1000, p99Ms: 1000 })).toBe(3);
  });
});
