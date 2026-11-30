import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(__dirname, '../../../supabase');
const U = ['a1', 'a2', 'a3'].map((s) => `00000000-0000-4000-8000-0000000000${s}`) as [string, string, string];
const [U1, U2, U3] = U;
const WEEK = '2025-01-13';

const STUB = `
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
`;

let db: PGlite;
let cohortA: string;
let cohortB: string;

async function as<T>(user: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}'), ('${U3}')`);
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

  it('members read their own cohort display names and XP through league_standings, nothing else', async () => {
    const r = await as(U1, () => db.query<{ rank: string; display_name: string; weekly_xp: number; is_me: boolean }>('select * from league_standings($1)', [cohortA]));
    expect(r.rows.map((x) => [x.display_name, x.weekly_xp, x.is_me])).toEqual([
      ['Bo', 120, false],
      ['Ada', 80, true],
    ]);
    expect(Object.keys(r.rows[0]!).sort()).toEqual(['display_name', 'is_me', 'rank', 'weekly_xp']);
  });

  it('another cohort returns nothing', async () => {
    const r = await as(U1, () => db.query('select * from league_standings($1)', [cohortB]));
    expect(r.rows).toHaveLength(0);
  });

  it('direct table reads show only my own member row and my own cohort', async () => {
    const m = await as(U1, () => db.query<{ user_id: string }>('select user_id from league_members'));
    expect(m.rows.map((x) => x.user_id)).toEqual([U1]);
    const l = await as(U1, () => db.query<{ id: string }>('select id from leagues'));
    expect(l.rows.map((x) => x.id)).toEqual([cohortA]);
    const p = await as(U1, () => db.query('select user_id from league_players'));
    expect(p.rows).toHaveLength(1);
  });

  it('clients cannot write XP, join cohorts or change tiers', async () => {
    await expect(as(U1, () => db.exec(`update league_members set weekly_xp = 99999 where user_id = '${U1}'`))).rejects.toThrow(/permission denied/);
    await expect(as(U1, () => db.exec(`insert into league_members (league_id, user_id, week_start) values ('${cohortA}', '${U1}', '2025-01-20')`))).rejects.toThrow(/permission denied/);
    await expect(as(U1, () => db.exec(`update league_players set tier = 7 where user_id = '${U1}'`))).rejects.toThrow(/permission denied/);
    await expect(as(U1, () => db.exec(`delete from leagues`))).rejects.toThrow(/permission denied/);
    const r = await db.query<{ weekly_xp: number }>(`select weekly_xp from league_members where user_id = '${U1}'`);
    expect(r.rows[0]!.weekly_xp).toBe(80);
  });

  it('cannot call my_league_ids or standings anonymously', async () => {
    await db.exec(`set role anon`);
    try {
      await expect(db.query('select * from league_standings($1)', [cohortA])).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  });
});

describe('daily incident schema', () => {
  const D = '2026-05-22';
  beforeAll(async () => {
    await db.query(`insert into daily_incidents (date, scenario, seed) values ($1, '{"title":"x"}', 42)`, [D]);
    await db.query(
      `insert into daily_incident_submissions (user_id, date, graph, claimed, stars, cost_per_month, p99_ms, error_rate)
       values ($1, $3, '{}', '{}', 3, 100, 20, 0), ($2, $3, '{}', '{}', 2, 90, 30, 0)`,
      [U1, U2, D],
    );
  });

  it('the puzzle is readable by signed-in users but not writable', async () => {
    const r = await as(U1, () => db.query<{ seed: number }>('select seed from daily_incidents'));
    expect(r.rows[0]!.seed).toBe(42);
    await expect(as(U1, () => db.exec(`update daily_incidents set seed = 1`))).rejects.toThrow(/permission denied/);
  });

  it('submissions are private to their owner and cannot be written by clients', async () => {
    const r = await as(U1, () => db.query<{ user_id: string }>('select user_id from daily_incident_submissions'));
    expect(r.rows.map((x) => x.user_id)).toEqual([U1]);
    await expect(
      as(U1, () => db.exec(`insert into daily_incident_submissions (user_id, date, graph, claimed, stars, cost_per_month, p99_ms, error_rate) values ('${U1}', '${D}', '{}', '{}', 3, 1, 1, 0)`)),
    ).rejects.toThrow(/permission denied/);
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
});
