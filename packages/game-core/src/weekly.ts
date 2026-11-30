import type { PlayerState } from './types';
import type { TimeZoneSpec } from './time';
import { addDays, localDate, weekStartOf } from './time';

/**
 * XP earned in the 7 local calendar days starting at `weekStart`.
 * `weekStart` is a "YYYY-MM-DD" local date, or an instant (epoch ms) that is converted to a local
 * date in `tz`. It is snapped back to that week's Monday so any day of the week works.
 * Days are keyed by the player's local date at the time of the event, so a player's week is always
 * their own Monday to Sunday, wherever they are.
 */
export function weeklyXp(state: PlayerState, weekStart: string | number, tz: TimeZoneSpec): number {
  const start = weekStartOf(typeof weekStart === 'number' ? localDate(weekStart, tz) : weekStart);
  let total = 0;
  for (let i = 0; i < 7; i++) total += state.days[addDays(start, i)]?.xp ?? 0;
  return total;
}

/** Monday (local) of the week containing the instant. */
export function currentWeekStart(now: number, tz: TimeZoneSpec): string {
  return weekStartOf(localDate(now, tz));
}
