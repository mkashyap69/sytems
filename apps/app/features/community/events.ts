// Seasonal events, the pure parts. An event plays like the Daily Incident (same starter town, same server-side
// verification), so this reuses the daily puzzle shape and only adds the event wording, the clock and the board.
import type { CallResult, EventLeaderboard, EventSubmitResponse, SeasonalEvent } from '@stackopolis/api-client';
import { puzzleFromServer, type DailyPuzzle } from '../engagement/daily';
import { failureView } from './failure';
import { t } from '../i18n';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const DAY = 86_400_000;
const HOUR = 3_600_000;

export function timeLeft(endsAt: string, now: number): string {
  const ms = Date.parse(endsAt) - now;
  if (!Number.isFinite(ms) || ms <= 0) return t('community.events.closed');
  if (ms >= DAY) {
    const d = Math.ceil(ms / DAY);
    return t('community.events.daysLeft', { n: d });
  }
  const h = Math.max(1, Math.ceil(ms / HOUR));
  return t('community.events.hoursLeft', { n: h });
}

/** What the reward is, in words. The server stores a loose object; unknown shapes read as a plain "Reward". */
export function rewardText(reward: Record<string, unknown> | null | undefined): string {
  if (!isObj(reward)) return 'A reward';
  const parts: string[] = [];
  if (typeof reward.bytes === 'number') parts.push(`${reward.bytes} Bytes`);
  if (typeof reward.badge === 'string' && reward.badge) parts.push(`the ${reward.badge.replace(/[-_]/g, ' ')} badge`);
  return parts.length ? parts.join(' and ') : 'A reward';
}

/** The event's puzzle in the shape the Daily Incident uses, or null when it cannot be played. */
export function eventPuzzle(ev: Pick<SeasonalEvent, 'name' | 'rules' | 'startsAt'>): DailyPuzzle | null {
  const rules = ev.rules;
  const scenario = isObj(rules.scenario) ? rules.scenario : null;
  if (!scenario || typeof rules.seed !== 'number') return null;
  const puzzle = puzzleFromServer({
    date: ev.startsAt.slice(0, 10),
    number: 0,
    title: typeof scenario.title === 'string' ? scenario.title : ev.name,
    brief: typeof rules.brief === 'string' && rules.brief ? rules.brief : typeof scenario.brief === 'string' ? scenario.brief : ev.name,
    sim: scenario.sim as never,
    goals: scenario.goals as never,
    seed: rules.seed,
  } as never);
  return puzzle ? { ...puzzle, title: puzzle.title || ev.name } : null;
}

export interface EventCard {
  id: string;
  name: string;
  brief: string;
  left: string;
  reward: string;
  minStars: number;
  joined: boolean;
  /** My best result, in words, or null. */
  mine: string | null;
  playable: boolean;
}

export function eventCard(ev: SeasonalEvent, now: number): EventCard {
  const puzzle = eventPuzzle(ev);
  const rulesBrief = typeof ev.rules.brief === 'string' ? ev.rules.brief : '';
  const minStars = typeof ev.rules.minStars === 'number' ? ev.rules.minStars : 1;
  return {
    id: ev.id,
    name: ev.name,
    brief: puzzle?.brief ?? rulesBrief,
    left: timeLeft(ev.endsAt, now),
    reward: rewardText(ev.reward),
    minStars,
    joined: ev.joined,
    mine: ev.me ? t('community.events.mine', { stars: ev.me.stars, cost: Math.round(ev.me.costPerMonth), p99: Math.round(ev.me.p99Ms), attempts: ev.me.attempts }) : null,
    playable: puzzle !== null && Date.parse(ev.endsAt) > now,
  };
}

export type EventSubmitView =
  | { kind: 'posted'; rank: number | null; stored: boolean; message: string; verified: EventSubmitResponse['verified'] }
  | { kind: 'differs'; message: string; verified: NonNullable<Extract<CallResult<EventSubmitResponse>, { ok: false }>['verified']> }
  | { kind: 'sign-in' | 'offline' | 'closed' | 'error'; message: string };

export function eventSubmitView(res: CallResult<EventSubmitResponse>): EventSubmitView {
  if (res.ok) {
    const { verified, rank, stored } = res.data;
    const message =
      rank === null
        ? 'Verified, but this design earned no stars, so it is not on the leaderboard.'
        : stored
          ? `Posted. You are #${rank} on the event leaderboard.`
          : `Verified. Your earlier design is better, so it stays. You are #${rank}.`;
    return { kind: 'posted', rank, stored, message, verified };
  }
  if (res.reason === 'rejected' && res.verified) {
    return { kind: 'differs', verified: res.verified, message: 'The town hall ran your design and got different numbers than your device. Its numbers are the ones that count.' };
  }
  if (res.error === 'event_not_open') return { kind: 'closed', message: 'This event has closed, so new scores cannot be posted.' };
  const f = failureView(res);
  return { kind: f.kind === 'sign-in' ? 'sign-in' : f.kind === 'offline' ? 'offline' : 'error', message: f.message };
}

export interface BoardRow {
  rank: number;
  name: string;
  stars: number;
  cost: string;
  p99: string;
  isMe: boolean;
}
export interface BoardView {
  rows: BoardRow[];
  me: BoardRow | null;
  myRank: number | null;
  empty: boolean;
  /** One line about the reward: earned, still to earn, or the event is over. */
  rewardLine: string;
}

export function boardView(lb: EventLeaderboard, minStars = 1): BoardView {
  const rowOf = (e: EventLeaderboard['entries'][number]): BoardRow => ({
    rank: e.rank,
    name: e.isMe ? 'You' : e.displayName,
    stars: e.stars,
    cost: `${Math.round(e.costPerMonth)} per month`,
    p99: `${Math.round(e.p99Ms)} ms`,
    isMe: e.isMe,
  });
  const rows = lb.entries.map(rowOf);
  const me = lb.me ? rowOf(lb.me) : null;
  const mine = rows.find((r) => r.isMe) ?? me;
  const reward = rewardText(lb.reward);
  return {
    rows,
    me,
    myRank: mine?.rank ?? null,
    empty: rows.length === 0 && !me,
    rewardLine: lb.rewardEarned ? t('community.events.rewardEarned', { reward }) : lb.open ? t('community.events.earnToWin', { minStars, reward }) : t('community.events.over'),
  };
}
