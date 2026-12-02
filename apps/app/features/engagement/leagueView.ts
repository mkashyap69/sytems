// Leagues, the pure parts: turns the server's answer (or its failure) into what the screen shows. No React.
import type { ApiClient, CallResult, LeagueResponse } from '@stackopolis/api-client';
import { t } from '../i18n';

type LeagueApi = Pick<ApiClient, 'getLeague' | 'setLeagueOptIn'>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The league week rolls over on Monday at 12:00 UTC (the server's rule), so the week ends 7 days and 12 hours after its Monday label. */
export const WEEK_ROLLOVER_HOURS = 12;

/** Epoch ms when the league week labelled `weekStart` ("YYYY-MM-DD", a Monday) ends. */
export function weekEndsAt(weekStart: string): number {
  return Date.parse(`${weekStart}T00:00:00Z`) + 7 * DAY + WEEK_ROLLOVER_HOURS * HOUR;
}

/** "2 days 4 hours left", "5 hours left", "Under an hour left", "The week is closing". */
export function timeLeftLabel(ms: number): string {
  if (ms <= 0) return t('community.league.closing');
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  if (days > 0) return t('community.league.daysHoursLeft', { days, hours });
  if (hours > 0) return t('community.events.hoursLeft', { n: hours });
  return t('community.league.underHour');
}

export interface LeagueRowView {
  rank: number;
  name: string;
  weeklyXp: number;
  isMe: boolean;
  zone: 'promote' | 'safe' | 'demote';
  /** Always words, never color alone. */
  zoneLabel: string;
}

export type LeagueView =
  | { kind: 'guest'; message: string }
  | { kind: 'offline'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'opt-in'; message: string }
  | {
      kind: 'standings';
      tierName: string;
      tier: number | null;
      rows: LeagueRowView[];
      myRank: number | null;
      myXp: number;
      timeLeft: string;
      promoteCount: number;
      demoteCount: number;
      /** One plain sentence about where I stand. */
      summary: string;
      /** What the zones mean in this league. */
      explainer: string;
    };

/** Ask the server and read the answer. */
export async function loadLeagueView(api: Pick<LeagueApi, 'getLeague'>, now: number): Promise<LeagueView> {
  return leagueView(await api.getLeague(), now);
}

/** Join or leave, then show the new standings. A failed opt call is shown as such instead of the old standings. */
export async function setOptAndLoad(api: LeagueApi, optIn: boolean, now: number): Promise<LeagueView> {
  const res = await api.setLeagueOptIn(optIn);
  if (!res.ok) return leagueView(res, now);
  return loadLeagueView(api, now);
}

/** The highest league tier (Planet-Scale). Nobody moves up from it. */
export const MAX_TIER = 7;

/** One plain sentence about what the zones mean in this league. */
export function zoneExplainer(tier: number | null, promoteCount: number, demoteCount: number): string {
  const up = tier !== null && tier >= MAX_TIER ? 'Nobody moves up from the top league.' : `The top ${promoteCount} move up a league (with some XP this week).`;
  const down = tier !== null && tier <= 1 ? 'Nobody moves down from the first league.' : `The bottom ${demoteCount} move down.`;
  return `${up} ${down} It happens when the week ends.`;
}

const ZONE_LABEL ={ promote: 'Moving up', safe: 'Safe', demote: 'Moving down' } as const;

export function leagueView(res: CallResult<LeagueResponse>, now: number): LeagueView {
  if (!res.ok) {
    switch (res.reason) {
      case 'guest':
        return { kind: 'guest', message: 'Sign in to join a league. Leagues compare your weekly XP with about 30 other players.' };
      case 'offline':
        return { kind: 'offline', message: 'No connection. Standings need the internet; your XP still counts and will show up when you are back online.' };
      case 'unauthorized':
        return { kind: 'guest', message: 'Your sign-in ran out. Sign in again to see your league.' };
      default:
        return { kind: 'error', message: 'The town hall did not answer. Try again in a moment.' };
    }
  }
  const d = res.data;
  if (!d.optedIn) {
    return { kind: 'opt-in', message: 'Leagues are optional. Join one to race a small group of players for weekly XP. You can leave at any time.' };
  }
  const rows: LeagueRowView[] = d.standings.map((s) => ({
    rank: s.rank,
    name: s.isMe ? 'You' : s.displayName,
    weeklyXp: s.weeklyXp,
    isMe: s.isMe,
    zone: s.zone,
    zoneLabel: ZONE_LABEL[s.zone],
  }));
  const mine = rows.find((r) => r.isMe) ?? null;
  const tierName = d.tierName ?? 'Localhost';
  const summary = !mine
    ? 'You are signed up. Your group is being put together.'
    : mine.zone === 'promote'
      ? `You are #${mine.rank} in ${tierName}: on track to move up.`
      : mine.zone === 'demote'
        ? `You are #${mine.rank} in ${tierName}: in the zone that moves down. Earn some XP to climb out.`
        : `You are #${mine.rank} in ${tierName}: safe for now.`;
  return {
    kind: 'standings',
    tierName,
    tier: d.tier,
    rows,
    myRank: d.me?.rank ?? mine?.rank ?? null,
    myXp: d.me?.weeklyXp ?? mine?.weeklyXp ?? 0,
    timeLeft: timeLeftLabel(weekEndsAt(d.weekStart) - now),
    promoteCount: d.promoteCount,
    demoteCount: d.demoteCount,
    summary,
    explainer: zoneExplainer(d.tier, d.promoteCount, d.demoteCount),
  };
}
