import type { PlayerState } from './types';
import { addDays, localDate } from './time';
import { goalXp, weekendShieldApplies } from './xp';

export const MAX_FREEZES = 2;
export const FREEZE_COST_BYTES = 50;
/** Streak milestones from the docs, with Bytes awarded (and one free freeze each, capped). */
export const MILESTONES: readonly { days: number; bytes: number }[] = [
  { days: 7, bytes: 25 },
  { days: 30, bytes: 100 },
  { days: 100, bytes: 300 },
  { days: 365, bytes: 1000 },
];
/** Minimum days between accepted timezone changes (anti-gaming, docs 04 section 6.2). */
export const TZ_CHANGE_COOLDOWN_DAYS = 7;

export type DayKind = 'active' | 'frozen' | 'repaired';

/**
 * Days that count toward the streak.
 * active = goal met (or enough session minutes); frozen = protected by a freeze (bridges, adds 0);
 * repaired = missed day recovered by a double-goal day the next calendar day.
 */
export function countedDays(state: PlayerState): Map<string, DayKind> {
  const out = new Map<string, DayKind>();
  for (const [d, a] of Object.entries(state.days)) if (a.met) out.set(d, 'active');
  for (const d of Object.keys(state.frozenDays)) if (!out.has(d)) out.set(d, 'frozen');
  // A double-goal day repairs the missed day before it, but only if a streak was alive the day before
  // that. Without this, a brand-new player's first big day would invent a streak day out of nothing.
  const base = new Set(out.keys());
  for (const [d, a] of Object.entries(state.days)) {
    if (!a.doubleMet) continue;
    const prev = addDays(d, -1);
    if (!out.has(prev) && base.has(addDays(prev, -1))) out.set(prev, 'repaired');
  }
  return out;
}

/** Current streak length as of `day`. Today not yet done does not break it; yesterday missed does. */
export function streakAt(state: PlayerState, day: string, counted = countedDays(state)): number {
  let cur = day;
  if (!counted.has(cur)) cur = addDays(cur, -1);
  let len = 0;
  while (counted.has(cur)) {
    if (counted.get(cur) !== 'frozen') len++;
    cur = addDays(cur, -1);
  }
  return len;
}

export function longestStreak(state: PlayerState): number {
  const counted = countedDays(state);
  const days = [...counted.keys()].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev !== null && addDays(prev, 1) === d ? run : 0;
    if (counted.get(d) !== 'frozen') run++;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export interface StreakInfo {
  today: string;
  current: number;
  longest: number;
  todayDone: boolean;
  /** Streak is alive but today is not done yet (evening nudge). */
  atRisk: boolean;
  freezes: number;
  /** Yesterday was missed with a live streak behind it: do a double day today to repair. */
  repair: { missedDay: string; xpNeeded: number } | null;
}

export function streakInfo(state: PlayerState, now: number): StreakInfo {
  const today = localDate(now, state.settings.tz);
  const counted = countedDays(state);
  const current = streakAt(state, today, counted);
  const todayDone = counted.has(today);
  const yesterday = addDays(today, -1);
  let repair: StreakInfo['repair'] = null;
  if (!todayDone && !counted.has(yesterday) && streakAt(state, addDays(today, -2), counted) > 0) {
    const need = 2 * goalXp(state.settings.dailyGoalMinutes, weekendShieldApplies(today, state.settings.weekendShield));
    repair = { missedDay: yesterday, xpNeeded: Math.max(0, need - (state.days[today]?.xp ?? 0)) };
  }
  return {
    today,
    current,
    longest: longestStreak(state),
    todayDone,
    atRisk: !todayDone && current > 0,
    freezes: state.freezes,
    repair,
  };
}

/**
 * Days between the last counted day and yesterday that freezes would need to cover, oldest first.
 * Returns [] when nothing is missed, or when the gap is larger than the freezes held (streak would break anyway).
 */
export function missedDaysToFreeze(state: PlayerState, now: number): string[] {
  const today = localDate(now, state.settings.tz);
  const counted = countedDays(state);
  if (counted.has(today) || state.freezes === 0) return [];
  const gap: string[] = [];
  let d = addDays(today, -1);
  while (!counted.has(d)) {
    gap.unshift(d);
    d = addDays(d, -1);
    if (gap.length > MAX_FREEZES) return [];
  }
  if (gap.length === 0 || gap.length > state.freezes) return [];
  // only protect a streak that exists
  if (streakAt(state, d, counted) === 0) return [];
  return gap;
}
