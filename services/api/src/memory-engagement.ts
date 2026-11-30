import type {
  DailyIncident,
  DailyIncidentRepository,
  LeaderboardRow,
  Score,
  StoredSubmission,
} from './daily-incident';
import { compareScores } from './daily-incident';
import type { LeagueRepository, MemberResult, OpenMember, PlayerRef, StandingRow } from './league';

interface Cohort {
  id: string;
  weekStart: string;
  tier: number;
  cohortNo: number;
  status: 'open' | 'settled';
}
interface Member {
  leagueId: string;
  userId: string;
  weekStart: string;
  weeklyXp: number;
  finalRank: number | null;
  outcome: string | null;
}

/** In-memory leagues for tests, mirroring the tables and their uniqueness rules. */
export class InMemoryLeagueRepository implements LeagueRepository {
  readonly players = new Map<string, number>();
  readonly cohorts: Cohort[] = [];
  readonly members: Member[] = [];
  readonly names = new Map<string, string>();
  private seq = 0;

  async getPlayer(userId: string): Promise<PlayerRef | null> {
    const tier = this.players.get(userId);
    return tier === undefined ? null : { userId, tier };
  }
  async setOptIn(userId: string, optIn: boolean): Promise<void> {
    if (!optIn) this.players.delete(userId);
    else if (!this.players.has(userId)) this.players.set(userId, 1);
  }
  async listPlayers(): Promise<PlayerRef[]> {
    return [...this.players].map(([userId, tier]) => ({ userId, tier }));
  }
  async getMembership(userId: string, weekStart: string) {
    const m = this.members.find((x) => x.userId === userId && x.weekStart === weekStart);
    const c = m && this.cohorts.find((k) => k.id === m.leagueId);
    return m && c ? { leagueId: c.id, tier: c.tier, status: c.status } : null;
  }
  async listStandings(leagueId: string): Promise<StandingRow[]> {
    return this.members
      .filter((m) => m.leagueId === leagueId)
      .map((m) => ({ userId: m.userId, displayName: this.names.get(m.userId) ?? '', weeklyXp: m.weeklyXp }));
  }
  async setWeeklyXp(userId: string, weekStart: string, xp: number): Promise<void> {
    const m = this.members.find((x) => x.userId === userId && x.weekStart === weekStart);
    if (m) m.weeklyXp = Math.max(0, Math.floor(xp));
  }
  async listOpenMembers(weekStart: string): Promise<OpenMember[]> {
    const out: OpenMember[] = [];
    for (const m of this.members) {
      const c = this.cohorts.find((k) => k.id === m.leagueId);
      if (c && c.weekStart === weekStart && c.status === 'open') {
        out.push({ userId: m.userId, leagueId: c.id, tier: c.tier, weeklyXp: m.weeklyXp });
      }
    }
    return out;
  }
  async listWeekXp(weekStart: string): Promise<Map<string, number>> {
    return new Map(this.members.filter((m) => m.weekStart === weekStart).map((m) => [m.userId, m.weeklyXp]));
  }
  async createCohort(weekStart: string, tier: number, cohortNo: number, userIds: string[]): Promise<string> {
    if (this.cohorts.some((c) => c.weekStart === weekStart && c.tier === tier && c.cohortNo === cohortNo)) {
      throw new Error('duplicate cohort');
    }
    const id = `league-${++this.seq}`;
    this.cohorts.push({ id, weekStart, tier, cohortNo, status: 'open' });
    for (const u of userIds) await this.addMember(id, u, weekStart);
    return id;
  }
  async findOpenCohort(weekStart: string, tier: number, maxSize: number): Promise<string | null> {
    for (const c of this.cohorts) {
      if (c.weekStart !== weekStart || c.tier !== tier || c.status !== 'open') continue;
      if (this.members.filter((m) => m.leagueId === c.id).length < maxSize) return c.id;
    }
    return null;
  }
  async nextCohortNo(weekStart: string, tier: number): Promise<number> {
    return 1 + Math.max(0, ...this.cohorts.filter((c) => c.weekStart === weekStart && c.tier === tier).map((c) => c.cohortNo));
  }
  async addMember(leagueId: string, userId: string, weekStart: string): Promise<void> {
    if (this.members.some((m) => m.userId === userId && m.weekStart === weekStart)) throw new Error('already in a cohort');
    this.members.push({ leagueId, userId, weekStart, weeklyXp: 0, finalRank: null, outcome: null });
  }
  async applySettlement(weekStart: string, results: (MemberResult & { leagueId: string })[]): Promise<void> {
    for (const r of results) {
      const m = this.members.find((x) => x.userId === r.userId && x.weekStart === weekStart);
      if (m) Object.assign(m, { weeklyXp: r.weeklyXp, finalRank: r.rank, outcome: r.outcome });
      if (this.players.has(r.userId)) this.players.set(r.userId, r.newTier);
      const c = this.cohorts.find((k) => k.id === r.leagueId);
      if (c) c.status = 'settled';
    }
  }
}

/** In-memory Daily Incident store for tests. */
export class InMemoryIncidentRepository implements DailyIncidentRepository {
  readonly incidents = new Map<string, DailyIncident>();
  readonly submissions = new Map<string, StoredSubmission>();
  readonly names = new Map<string, string>();

  async getIncident(date: string) {
    return this.incidents.get(date) ?? null;
  }
  async getSubmission(userId: string, date: string) {
    return this.submissions.get(`${userId}|${date}`) ?? null;
  }
  async saveSubmission(row: StoredSubmission) {
    this.submissions.set(`${row.userId}|${row.date}`, row);
  }
  private ranked(date: string) {
    return [...this.submissions.values()]
      .filter((s) => s.date === date && s.stars >= 1)
      .sort((a, b) => compareScores(a, b) || (a.userId < b.userId ? -1 : 1));
  }
  async top(date: string, limit: number): Promise<LeaderboardRow[]> {
    return this.ranked(date)
      .slice(0, limit)
      .map((s) => ({
        userId: s.userId,
        displayName: this.names.get(s.userId) ?? '',
        stars: s.stars,
        costPerMonth: s.costPerMonth,
        p99Ms: s.p99Ms,
      }));
  }
  async countAhead(date: string, score: Score) {
    return this.ranked(date).filter((s) => compareScores(s, score) < 0).length;
  }
}
