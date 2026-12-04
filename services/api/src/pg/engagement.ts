import type { DailyIncident, DailyIncidentRepository, LeaderboardRow, Score, StoredSubmission } from '../daily-incident';
import type { LeagueRepository, MemberResult, OpenMember, PlayerRef, StandingRow } from '../league';
import { param } from './sql';
import type { Sql } from './sql';

/** Postgres adapter for leagues. Every write is absolute, so a crashed weekly run can simply be retried. */
export class PgLeagueRepository implements LeagueRepository {
  constructor(private readonly sql: Sql) {}

  async getPlayer(userId: string): Promise<PlayerRef | null> {
    const r = await this.sql.query<{ tier: number }>('select tier from league_players where user_id = $1', [userId]);
    return r.rows[0] ? { userId, tier: r.rows[0].tier } : null;
  }
  async setOptIn(userId: string, optIn: boolean): Promise<void> {
    if (optIn) await this.sql.query('insert into league_players (user_id) values ($1) on conflict (user_id) do nothing', [userId]);
    else await this.sql.query('delete from league_players where user_id = $1', [userId]);
  }
  async listPlayers(): Promise<PlayerRef[]> {
    const r = await this.sql.query<{ user_id: string; tier: number }>('select user_id, tier from league_players');
    return r.rows.map((x) => ({ userId: x.user_id, tier: x.tier }));
  }
  async getMembership(userId: string, weekStart: string) {
    const r = await this.sql.query<{ league_id: string; tier: number; status: 'open' | 'settled' }>(
      `select m.league_id, l.tier, l.status from league_members m join leagues l on l.id = m.league_id
       where m.user_id = $1 and m.week_start = $2::date`,
      [userId, weekStart],
    );
    const x = r.rows[0];
    return x ? { leagueId: x.league_id, tier: x.tier, status: x.status } : null;
  }
  async listStandings(leagueId: string): Promise<StandingRow[]> {
    const r = await this.sql.query<{ user_id: string; display_name: string | null; weekly_xp: number }>(
      `select m.user_id, p.display_name, m.weekly_xp from league_members m left join profiles p on p.user_id = m.user_id
       where m.league_id = $1`,
      [leagueId],
    );
    return r.rows.map((x) => ({ userId: x.user_id, displayName: x.display_name ?? '', weeklyXp: x.weekly_xp }));
  }
  async setWeeklyXp(userId: string, weekStart: string, xp: number): Promise<void> {
    await this.sql.query('update league_members set weekly_xp = $3, updated_at = now() where user_id = $1 and week_start = $2::date', [
      userId,
      weekStart,
      Math.max(0, Math.floor(xp)),
    ]);
  }
  async listOpenMembers(weekStart: string): Promise<OpenMember[]> {
    const r = await this.sql.query<{ user_id: string; league_id: string; weekly_xp: number; tier: number }>(
      `select m.user_id, m.league_id, m.weekly_xp, l.tier from league_members m join leagues l on l.id = m.league_id
       where m.week_start = $1::date and l.status = 'open'`,
      [weekStart],
    );
    return r.rows.map((x) => ({ userId: x.user_id, leagueId: x.league_id, tier: x.tier, weeklyXp: x.weekly_xp }));
  }
  async listWeekXp(weekStart: string): Promise<Map<string, number>> {
    const r = await this.sql.query<{ user_id: string; weekly_xp: number }>('select user_id, weekly_xp from league_members where week_start = $1::date', [weekStart]);
    return new Map(r.rows.map((x) => [x.user_id, x.weekly_xp]));
  }
  async createCohort(weekStart: string, tier: number, cohortNo: number, userIds: string[]): Promise<string> {
    // One statement: the cohort and its members are created together or not at all.
    const r = await this.sql.query<{ id: string }>(
      `with c as (insert into leagues (week_start, tier, cohort_no) values ($1::date, $2, $3) returning id),
            m as (insert into league_members (league_id, user_id, week_start)
                  select c.id, u.value, $1::date from c, jsonb_array_elements_text($4::jsonb) as u(value))
       select id from c`,
      [weekStart, tier, cohortNo, JSON.stringify(userIds)],
    );
    return r.rows[0]!.id;
  }
  async findOpenCohort(weekStart: string, tier: number, maxSize: number): Promise<string | null> {
    const r = await this.sql.query<{ id: string }>(
      `select l.id from leagues l
       where l.week_start = $1::date and l.tier = $2 and l.status = 'open'
         and (select count(*) from league_members m where m.league_id = l.id) < $3
       order by l.cohort_no limit 1`,
      [weekStart, tier, maxSize],
    );
    return r.rows[0]?.id ?? null;
  }
  async nextCohortNo(weekStart: string, tier: number): Promise<number> {
    const r = await this.sql.query<{ n: number }>('select coalesce(max(cohort_no), 0)::int + 1 as n from leagues where week_start = $1::date and tier = $2', [weekStart, tier]);
    return r.rows[0]!.n;
  }
  async addMember(leagueId: string, userId: string, weekStart: string): Promise<void> {
    await this.sql.query('insert into league_members (league_id, user_id, week_start) values ($1, $2, $3::date)', [leagueId, userId, weekStart]);
  }
  async applySettlement(weekStart: string, results: (MemberResult & { leagueId: string })[]): Promise<void> {
    for (const r of results) {
      await this.sql.query(
        'update league_members set weekly_xp = $3, final_rank = $4, outcome = $5, updated_at = now() where user_id = $1 and week_start = $2::date',
        [r.userId, weekStart, r.weeklyXp, r.rank, r.outcome],
      );
      // Only players still opted in keep a tier row to move.
      await this.sql.query('update league_players set tier = $2 where user_id = $1', [r.userId, r.newTier]);
    }
    // Mark cohorts settled last, so a crashed run is retried from the top (all writes above are absolute).
    for (const id of new Set(results.map((r) => r.leagueId))) {
      await this.sql.query(`update leagues set status = 'settled' where id = $1`, [id]);
    }
  }
}

interface SubRow {
  user_id: string;
  date: string;
  graph: StoredSubmission['graph'];
  claimed: StoredSubmission['claimed'];
  stars: number;
  cost_per_month: number | string;
  p99_ms: number | string;
  error_rate: number | string;
  attempts: number;
}
const toSub = (r: SubRow): StoredSubmission => ({
  userId: r.user_id,
  date: r.date,
  graph: r.graph,
  claimed: r.claimed,
  stars: r.stars,
  costPerMonth: Number(r.cost_per_month),
  p99Ms: Number(r.p99_ms),
  errorRate: Number(r.error_rate),
  attempts: r.attempts,
});

const SUB_COLS = 'user_id, date::text as date, graph, claimed, stars, cost_per_month, p99_ms, error_rate, attempts';

export class PgIncidentRepository implements DailyIncidentRepository {
  constructor(private readonly sql: Sql) {}

  async getIncident(date: string): Promise<DailyIncident | null> {
    const r = await this.sql.query<{ date: string; scenario: DailyIncident['scenario']; seed: number }>(
      'select date::text as date, scenario, seed from daily_incidents where date = $1::date',
      [date],
    );
    const x = r.rows[0];
    return x ? { date: x.date, scenario: x.scenario, seed: x.seed } : null;
  }
  async getSubmission(userId: string, date: string): Promise<StoredSubmission | null> {
    const r = await this.sql.query<SubRow>(`select ${SUB_COLS} from daily_incident_submissions where user_id = $1 and date = $2::date`, [userId, date]);
    return r.rows[0] ? toSub(r.rows[0]) : null;
  }
  async saveSubmission(row: StoredSubmission): Promise<void> {
    await this.sql.query(
      `insert into daily_incident_submissions (user_id, date, graph, claimed, stars, cost_per_month, p99_ms, error_rate, attempts, updated_at)
       values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, now())
       on conflict (user_id, date) do update set graph = excluded.graph, claimed = excluded.claimed, stars = excluded.stars,
         cost_per_month = excluded.cost_per_month, p99_ms = excluded.p99_ms, error_rate = excluded.error_rate,
         attempts = excluded.attempts, updated_at = now()`,
      [row.userId, row.date, param(row.graph), param(row.claimed), row.stars, row.costPerMonth, row.p99Ms, row.errorRate, row.attempts],
    );
  }
  async top(date: string, limit: number): Promise<LeaderboardRow[]> {
    const r = await this.sql.query<SubRow & { display_name: string | null }>(
      `select s.user_id, s.stars, s.cost_per_month, s.p99_ms, p.display_name
       from daily_incident_submissions s left join profiles p on p.user_id = s.user_id
       where s.date = $1::date and s.stars >= 1
       order by s.stars desc, s.cost_per_month, s.p99_ms, s.user_id limit $2`,
      [date, Math.max(1, Math.floor(limit))],
    );
    return r.rows.map((x) => ({
      userId: x.user_id,
      displayName: x.display_name ?? '',
      stars: x.stars,
      costPerMonth: Number(x.cost_per_month),
      p99Ms: Number(x.p99_ms),
    }));
  }
  async countAhead(date: string, s: Score): Promise<number> {
    const r = await this.sql.query<{ n: number }>(
      `select count(*)::int as n from daily_incident_submissions
       where date = $1::date and stars >= 1
         and (stars > $2 or (stars = $2 and cost_per_month < $3) or (stars = $2 and cost_per_month = $3 and p99_ms < $4))`,
      [date, s.stars, s.costPerMonth, s.p99Ms],
    );
    return r.rows[0]!.n;
  }
}
