import { addDays, replay, weeklyXp, weekStartOf } from '@stackopolis/game-core';
import type { EventRepository } from './types';

/** Tiers named after network scale (docs/01 section 6). Index + 1 is the tier number stored in the database. */
export const LEAGUE_TIERS = ['Localhost', 'LAN', 'Metro', 'Region', 'Continent', 'Global', 'Planet-Scale'] as const;
export const MAX_TIER = LEAGUE_TIERS.length;
/** Docs say "about 30". */
export const COHORT_SIZE = 30;
/** Not in the docs: top 5 move up, bottom 5 move down (never more than a third of a small cohort each). */
export const PROMOTE_COUNT = 5;
export const DEMOTE_COUNT = 5;
/** The league week rolls over on Monday at 12:00 UTC, after every timezone has finished its Sunday (UTC-12). */
export const WEEK_ROLLOVER_HOURS = 12;
export const ANONYMOUS_NAME = 'Anonymous citizen';

/** Monday (UTC date label) of the league week that is current at `now`. */
export function leagueWeekStart(now: number): string {
  return weekStartOf(new Date(now - WEEK_ROLLOVER_HOURS * 3_600_000).toISOString().slice(0, 10));
}

export interface PlayerRef {
  userId: string;
  tier: number;
}

export interface CohortPlan {
  tier: number;
  cohortNo: number;
  userIds: string[];
}

/**
 * Split opted-in players into cohorts of about `size`, per tier. Players with similar recent activity
 * share a cohort (sorted by last week's XP, then id). Cohort sizes differ by at most one, so a tier of 61
 * becomes 3 cohorts of 20 or 21 rather than 30 + 30 + 1. Deterministic.
 */
export function planCohorts(
  players: readonly (PlayerRef & { prevXp: number })[],
  size = COHORT_SIZE,
): CohortPlan[] {
  const byTier = new Map<number, (PlayerRef & { prevXp: number })[]>();
  for (const p of players) byTier.set(p.tier, [...(byTier.get(p.tier) ?? []), p]);
  const plans: CohortPlan[] = [];
  for (const tier of [...byTier.keys()].sort((a, b) => a - b)) {
    const list = byTier.get(tier)!.sort((a, b) => b.prevXp - a.prevXp || (a.userId < b.userId ? -1 : 1));
    const k = Math.ceil(list.length / size);
    for (let c = 0; c < k; c++) {
      const from = Math.floor((c * list.length) / k);
      const to = Math.floor(((c + 1) * list.length) / k);
      plans.push({ tier, cohortNo: c + 1, userIds: list.slice(from, to).map((p) => p.userId) });
    }
  }
  return plans;
}

export interface MemberXp {
  userId: string;
  weeklyXp: number;
}

export type Outcome = 'promoted' | 'demoted' | 'stayed';

export interface MemberResult {
  userId: string;
  rank: number;
  weeklyXp: number;
  outcome: Outcome;
  newTier: number;
}

/** How many move up and down in a cohort of `n`: the configured counts, capped at a third each. */
export function movers(n: number, promote = PROMOTE_COUNT, demote = DEMOTE_COUNT): { up: number; down: number } {
  const cap = Math.floor(n / 3);
  return { up: Math.min(promote, cap), down: Math.min(demote, cap) };
}

export function rankMembers<T extends MemberXp>(members: readonly T[]): T[] {
  return [...members].sort((a, b) => b.weeklyXp - a.weeklyXp || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
}

/**
 * End-of-week result for one cohort. Top N promote (they must have earned XP, and the top tier stays put);
 * bottom N demote (the bottom tier stays put). Ties break by user id so the result is deterministic.
 */
export function settleCohort(
  members: readonly MemberXp[],
  tier: number,
  promote = PROMOTE_COUNT,
  demote = DEMOTE_COUNT,
): MemberResult[] {
  const ranked = rankMembers(members);
  const { up, down } = movers(ranked.length, promote, demote);
  return ranked.map((m, i) => {
    let outcome: Outcome = 'stayed';
    if (i < up && m.weeklyXp > 0 && tier < MAX_TIER) outcome = 'promoted';
    else if (i >= ranked.length - down && tier > 1) outcome = 'demoted';
    const newTier = outcome === 'promoted' ? tier + 1 : outcome === 'demoted' ? tier - 1 : tier;
    return { userId: m.userId, rank: i + 1, weeklyXp: m.weeklyXp, outcome, newTier };
  });
}

export interface StandingRow {
  userId: string;
  displayName: string;
  weeklyXp: number;
}

export interface OpenMember {
  userId: string;
  leagueId: string;
  tier: number;
  weeklyXp: number;
}

/** Persistence port for leagues. The service-role adapter implements it; everything else is pure. */
export interface LeagueRepository {
  getPlayer(userId: string): Promise<PlayerRef | null>;
  /** Opt in (tier 1 for a new player, an existing tier is kept) or out (the player row is removed). */
  setOptIn(userId: string, optIn: boolean): Promise<void>;
  listPlayers(): Promise<PlayerRef[]>;
  getMembership(userId: string, weekStart: string): Promise<{ leagueId: string; tier: number; status: 'open' | 'settled' } | null>;
  listStandings(leagueId: string): Promise<StandingRow[]>;
  setWeeklyXp(userId: string, weekStart: string, xp: number): Promise<void>;
  /** Every member of a not-yet-settled cohort of that week. */
  listOpenMembers(weekStart: string): Promise<OpenMember[]>;
  /** Weekly XP of every member of that week (for similar-activity grouping). */
  listWeekXp(weekStart: string): Promise<Map<string, number>>;
  createCohort(weekStart: string, tier: number, cohortNo: number, userIds: string[]): Promise<string>;
  /** An open cohort of the tier with fewer than `maxSize` members, for a late joiner. */
  findOpenCohort(weekStart: string, tier: number, maxSize: number): Promise<string | null>;
  nextCohortNo(weekStart: string, tier: number): Promise<number>;
  addMember(leagueId: string, userId: string, weekStart: string): Promise<void>;
  /** Write rank and outcome, move opted-in players to their new tier, mark cohorts settled. Must be idempotent. */
  applySettlement(weekStart: string, results: (MemberResult & { leagueId: string })[]): Promise<void>;
}

/** Weekly XP from the user's synced events, in their own local week. Never from a client number. */
export async function computeWeeklyXp(events: EventRepository, userId: string, weekStart: string): Promise<number> {
  const state = replay(await events.listEvents(userId));
  return weeklyXp(state, weekStart, state.settings.tz);
}

/** Recompute and store the caller's XP if they are in a cohort that week. Returns true when stored. */
export async function refreshMemberXp(
  deps: { league: LeagueRepository; events: EventRepository },
  userId: string,
  now: number,
): Promise<boolean> {
  const weekStart = leagueWeekStart(now);
  const m = await deps.league.getMembership(userId, weekStart);
  if (!m || m.status !== 'open') return false;
  await deps.league.setWeeklyXp(userId, weekStart, await computeWeeklyXp(deps.events, userId, weekStart));
  return true;
}

/** Put one opted-in player into the week's league: a cohort with room, or a new one. */
export async function placePlayer(league: LeagueRepository, userId: string, weekStart: string): Promise<string | null> {
  const player = await league.getPlayer(userId);
  if (!player) return null;
  const existing = await league.getMembership(userId, weekStart);
  if (existing) return existing.leagueId;
  const open = await league.findOpenCohort(weekStart, player.tier, COHORT_SIZE);
  if (open) {
    await league.addMember(open, userId, weekStart);
    return open;
  }
  return league.createCohort(weekStart, player.tier, await league.nextCohortNo(weekStart, player.tier), [userId]);
}

/** Assign every opted-in player who has no cohort this week. Safe to run twice. */
export async function assignWeek(league: LeagueRepository, weekStart: string): Promise<{ cohorts: number; players: number }> {
  const [players, open, prev] = await Promise.all([
    league.listPlayers(),
    league.listOpenMembers(weekStart),
    league.listWeekXp(addDays(weekStart, -7)),
  ]);
  const placed = new Set(open.map((m) => m.userId));
  const todo = players.filter((p) => !placed.has(p.userId));
  // Players already placed this week keep their cohort; new ones fill fresh cohorts, balanced per tier.
  const plans = planCohorts(todo.map((p) => ({ ...p, prevXp: prev.get(p.userId) ?? 0 })));
  let cohorts = 0;
  for (const plan of plans) {
    const no = await league.nextCohortNo(weekStart, plan.tier);
    await league.createCohort(weekStart, plan.tier, no, plan.userIds);
    cohorts++;
  }
  return { cohorts, players: todo.length };
}

/** Promote and demote at the end of a week. Only touches cohorts that are still open. */
export async function settleWeek(
  league: LeagueRepository,
  weekStart: string,
  promote = PROMOTE_COUNT,
  demote = DEMOTE_COUNT,
): Promise<{ cohorts: number; promoted: number; demoted: number }> {
  const members = await league.listOpenMembers(weekStart);
  const byLeague = new Map<string, OpenMember[]>();
  for (const m of members) byLeague.set(m.leagueId, [...(byLeague.get(m.leagueId) ?? []), m]);
  const results: (MemberResult & { leagueId: string })[] = [];
  for (const [leagueId, list] of byLeague) {
    for (const r of settleCohort(list, list[0]!.tier, promote, demote)) results.push({ ...r, leagueId });
  }
  await league.applySettlement(weekStart, results);
  return {
    cohorts: byLeague.size,
    promoted: results.filter((r) => r.outcome === 'promoted').length,
    demoted: results.filter((r) => r.outcome === 'demoted').length,
  };
}

export interface WeeklyJobResult {
  settledWeek: string;
  assignedWeek: string;
  settled: { cohorts: number; promoted: number; demoted: number };
  assigned: { cohorts: number; players: number };
}

/**
 * The weekly job (POST /jobs/league-weekly from Cloud Scheduler every Monday at or after 12:00 UTC):
 * refresh last week's XP from events, settle it, then place everyone for the new week.
 * Running it again in the same week changes nothing.
 */
export async function runLeagueWeekly(deps: {
  league: LeagueRepository;
  events: EventRepository;
  now: number;
  promote?: number;
  demote?: number;
}): Promise<WeeklyJobResult> {
  const week = leagueWeekStart(deps.now);
  const prev = addDays(week, -7);
  for (const m of await deps.league.listOpenMembers(prev)) {
    await deps.league.setWeeklyXp(m.userId, prev, await computeWeeklyXp(deps.events, m.userId, prev));
  }
  const settled = await settleWeek(deps.league, prev, deps.promote, deps.demote);
  const assigned = await assignWeek(deps.league, week);
  for (const m of await deps.league.listOpenMembers(week)) {
    await deps.league.setWeeklyXp(m.userId, week, await computeWeeklyXp(deps.events, m.userId, week));
  }
  return { settledWeek: prev, assignedWeek: week, settled, assigned };
}

export interface LeagueStanding {
  rank: number;
  displayName: string;
  weeklyXp: number;
  isMe: boolean;
  zone: 'promote' | 'safe' | 'demote';
}

export interface LeagueResponse {
  optedIn: boolean;
  weekStart: string;
  /** Tier number 1..7 and its name; null when not in a cohort. */
  tier: number | null;
  tierName: string | null;
  standings: LeagueStanding[];
  me: { rank: number; weeklyXp: number } | null;
  promoteCount: number;
  demoteCount: number;
}

export type LeagueResult = { status: 200; body: LeagueResponse };

/** GET /league: caller's cohort standings for the current week. Other players appear by display name only. */
export async function handleGetLeague(deps: {
  userId: string;
  league: LeagueRepository;
  events: EventRepository;
  now: number;
}): Promise<LeagueResult> {
  const { userId, league, events, now } = deps;
  const weekStart = leagueWeekStart(now);
  const empty: LeagueResponse = {
    optedIn: false,
    weekStart,
    tier: null,
    tierName: null,
    standings: [],
    me: null,
    promoteCount: 0,
    demoteCount: 0,
  };
  const player = await league.getPlayer(userId);
  if (!player) return { status: 200, body: empty };
  await placePlayer(league, userId, weekStart);
  await refreshMemberXp({ league, events }, userId, now);
  const m = await league.getMembership(userId, weekStart);
  if (!m) return { status: 200, body: { ...empty, optedIn: true } };

  const rows = rankMembers(await league.listStandings(m.leagueId));
  const { up, down } = movers(rows.length);
  const standings: LeagueStanding[] = rows.map((r, i) => ({
    rank: i + 1,
    displayName: r.displayName.trim() || ANONYMOUS_NAME,
    weeklyXp: r.weeklyXp,
    isMe: r.userId === userId,
    zone: i < up && r.weeklyXp > 0 && m.tier < MAX_TIER ? 'promote' : i >= rows.length - down && m.tier > 1 ? 'demote' : 'safe',
  }));
  const mine = standings.find((s) => s.isMe);
  return {
    status: 200,
    body: {
      optedIn: true,
      weekStart,
      tier: m.tier,
      tierName: LEAGUE_TIERS[m.tier - 1] ?? null,
      standings,
      me: mine ? { rank: mine.rank, weeklyXp: mine.weeklyXp } : null,
      promoteCount: up,
      demoteCount: down,
    },
  };
}

/** POST /league/opt { optIn }. */
export async function handleLeagueOpt(deps: { userId: string; body: unknown; league: LeagueRepository; now: number }) {
  const optIn = (deps.body as { optIn?: unknown } | null)?.optIn;
  if (typeof optIn !== 'boolean') return { status: 400 as const, body: { error: 'body must be { optIn: boolean }' } };
  await deps.league.setOptIn(deps.userId, optIn);
  if (optIn) await placePlayer(deps.league, deps.userId, leagueWeekStart(deps.now));
  return { status: 200 as const, body: { optedIn: optIn } };
}
