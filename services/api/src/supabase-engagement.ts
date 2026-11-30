import type { DailyIncident, DailyIncidentRepository, LeaderboardRow, Score, StoredSubmission } from './daily-incident';
import type { LeagueRepository, MemberResult, OpenMember, PlayerRef, StandingRow } from './league';
import type { SupabaseLike } from './supabase-repo';

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

const names = async (db: SupabaseLike, ids: string[]): Promise<Map<string, string>> => {
  if (!ids.length) return new Map();
  const rows = must<{ user_id: string; display_name: string }[]>(
    await db.from('profiles').select('user_id,display_name').in('user_id', ids),
    'profiles',
  );
  return new Map(rows.map((r) => [r.user_id, r.display_name]));
};

/** Service-role adapter for leagues. Not unit-tested against supabase-js; the SQL is tested with PGlite. */
export class SupabaseLeagueRepository implements LeagueRepository {
  constructor(private readonly db: SupabaseLike) {}

  async getPlayer(userId: string): Promise<PlayerRef | null> {
    const r = must<{ tier: number } | null>(await this.db.from('league_players').select('tier').eq('user_id', userId).maybeSingle(), 'get player');
    return r ? { userId, tier: r.tier } : null;
  }
  async setOptIn(userId: string, optIn: boolean): Promise<void> {
    if (optIn) {
      must(await this.db.from('league_players').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true }), 'opt in');
    } else {
      must(await this.db.from('league_players').delete().eq('user_id', userId), 'opt out');
    }
  }
  async listPlayers(): Promise<PlayerRef[]> {
    const rows = must<{ user_id: string; tier: number }[]>(await this.db.from('league_players').select('user_id,tier'), 'list players');
    return rows.map((r) => ({ userId: r.user_id, tier: r.tier }));
  }
  async getMembership(userId: string, weekStart: string) {
    const r = must<{ league_id: string; leagues: { tier: number; status: 'open' | 'settled' } } | null>(
      await this.db
        .from('league_members')
        .select('league_id, leagues!inner(tier,status)')
        .eq('user_id', userId)
        .eq('week_start', weekStart)
        .maybeSingle(),
      'membership',
    );
    return r ? { leagueId: r.league_id, tier: r.leagues.tier, status: r.leagues.status } : null;
  }
  async listStandings(leagueId: string): Promise<StandingRow[]> {
    const rows = must<{ user_id: string; weekly_xp: number }[]>(
      await this.db.from('league_members').select('user_id,weekly_xp').eq('league_id', leagueId),
      'standings',
    );
    const n = await names(this.db, rows.map((r) => r.user_id));
    return rows.map((r) => ({ userId: r.user_id, displayName: n.get(r.user_id) ?? '', weeklyXp: r.weekly_xp }));
  }
  async setWeeklyXp(userId: string, weekStart: string, xp: number): Promise<void> {
    must(
      await this.db
        .from('league_members')
        .update({ weekly_xp: Math.max(0, Math.floor(xp)), updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('week_start', weekStart),
      'set xp',
    );
  }
  async listOpenMembers(weekStart: string): Promise<OpenMember[]> {
    const rows = must<{ user_id: string; league_id: string; weekly_xp: number; leagues: { tier: number } }[]>(
      await this.db
        .from('league_members')
        .select('user_id,league_id,weekly_xp, leagues!inner(tier,status)')
        .eq('week_start', weekStart)
        .eq('leagues.status', 'open'),
      'open members',
    );
    return rows.map((r) => ({ userId: r.user_id, leagueId: r.league_id, tier: r.leagues.tier, weeklyXp: r.weekly_xp }));
  }
  async listWeekXp(weekStart: string): Promise<Map<string, number>> {
    const rows = must<{ user_id: string; weekly_xp: number }[]>(
      await this.db.from('league_members').select('user_id,weekly_xp').eq('week_start', weekStart),
      'week xp',
    );
    return new Map(rows.map((r) => [r.user_id, r.weekly_xp]));
  }
  async createCohort(weekStart: string, tier: number, cohortNo: number, userIds: string[]): Promise<string> {
    const c = must<{ id: string }>(
      await this.db.from('leagues').insert({ week_start: weekStart, tier, cohort_no: cohortNo }).select('id').single(),
      'create cohort',
    );
    if (userIds.length) {
      must(
        await this.db
          .from('league_members')
          .insert(userIds.map((u) => ({ league_id: c.id, user_id: u, week_start: weekStart }))),
        'add members',
      );
    }
    return c.id;
  }
  async findOpenCohort(weekStart: string, tier: number, maxSize: number): Promise<string | null> {
    const cohorts = must<{ id: string }[]>(
      await this.db.from('leagues').select('id').eq('week_start', weekStart).eq('tier', tier).eq('status', 'open'),
      'cohorts',
    );
    for (const c of cohorts) {
      const res = await this.db.from('league_members').select('user_id', { count: 'exact', head: true }).eq('league_id', c.id);
      if (res.error) throw new Error(`count: ${res.error.message}`);
      if ((res.count ?? 0) < maxSize) return c.id;
    }
    return null;
  }
  async nextCohortNo(weekStart: string, tier: number): Promise<number> {
    const rows = must<{ cohort_no: number }[]>(
      await this.db.from('leagues').select('cohort_no').eq('week_start', weekStart).eq('tier', tier).order('cohort_no', { ascending: false }).limit(1),
      'cohort no',
    );
    return (rows[0]?.cohort_no ?? 0) + 1;
  }
  async addMember(leagueId: string, userId: string, weekStart: string): Promise<void> {
    must(await this.db.from('league_members').insert({ league_id: leagueId, user_id: userId, week_start: weekStart }), 'add member');
  }
  async applySettlement(weekStart: string, results: (MemberResult & { leagueId: string })[]): Promise<void> {
    for (const r of results) {
      must(
        await this.db
          .from('league_members')
          .update({ weekly_xp: r.weeklyXp, final_rank: r.rank, outcome: r.outcome, updated_at: new Date().toISOString() })
          .eq('user_id', r.userId)
          .eq('week_start', weekStart),
        'settle member',
      );
      // Only players still opted in keep a tier row to move.
      must(await this.db.from('league_players').update({ tier: r.newTier }).eq('user_id', r.userId), 'move tier');
    }
    // Mark cohorts settled last, so a crashed run is retried from the top (all writes above are absolute).
    for (const id of new Set(results.map((r) => r.leagueId))) {
      must(await this.db.from('leagues').update({ status: 'settled' }).eq('id', id), 'close cohort');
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

export class SupabaseIncidentRepository implements DailyIncidentRepository {
  constructor(private readonly db: SupabaseLike) {}

  async getIncident(date: string): Promise<DailyIncident | null> {
    const r = must<{ date: string; scenario: DailyIncident['scenario']; seed: number } | null>(
      await this.db.from('daily_incidents').select('date,scenario,seed').eq('date', date).maybeSingle(),
      'incident',
    );
    return r ? { date: r.date, scenario: r.scenario, seed: r.seed } : null;
  }
  async getSubmission(userId: string, date: string): Promise<StoredSubmission | null> {
    const r = must<SubRow | null>(
      await this.db.from('daily_incident_submissions').select('*').eq('user_id', userId).eq('date', date).maybeSingle(),
      'submission',
    );
    return r ? toSub(r) : null;
  }
  async saveSubmission(row: StoredSubmission): Promise<void> {
    must(
      await this.db.from('daily_incident_submissions').upsert(
        {
          user_id: row.userId,
          date: row.date,
          graph: row.graph,
          claimed: row.claimed,
          stars: row.stars,
          cost_per_month: row.costPerMonth,
          p99_ms: row.p99Ms,
          error_rate: row.errorRate,
          attempts: row.attempts,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,date' },
      ),
      'save submission',
    );
  }
  async top(date: string, limit: number): Promise<LeaderboardRow[]> {
    const rows = must<SubRow[]>(
      await this.db
        .from('daily_incident_submissions')
        .select('user_id,date,stars,cost_per_month,p99_ms,error_rate,attempts,graph,claimed')
        .eq('date', date)
        .gte('stars', 1)
        .order('stars', { ascending: false })
        .order('cost_per_month', { ascending: true })
        .order('p99_ms', { ascending: true })
        .order('user_id', { ascending: true })
        .limit(limit),
      'leaderboard',
    );
    const n = await names(this.db, rows.map((r) => r.user_id));
    return rows.map((r) => ({
      userId: r.user_id,
      displayName: n.get(r.user_id) ?? '',
      stars: r.stars,
      costPerMonth: Number(r.cost_per_month),
      p99Ms: Number(r.p99_ms),
    }));
  }
  async countAhead(date: string, s: Score): Promise<number> {
    const res = await this.db
      .from('daily_incident_submissions')
      .select('user_id', { count: 'exact', head: true })
      .eq('date', date)
      .gte('stars', 1)
      .or(
        `stars.gt.${s.stars},and(stars.eq.${s.stars},cost_per_month.lt.${s.costPerMonth}),` +
          `and(stars.eq.${s.stars},cost_per_month.eq.${s.costPerMonth},p99_ms.lt.${s.p99Ms})`,
      );
    if (res.error) throw new Error(`count ahead: ${res.error.message}`);
    return res.count ?? 0;
  }
}
