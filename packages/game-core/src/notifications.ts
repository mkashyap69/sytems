import type { PlayerState } from './types';
import type { TimeZoneSpec } from './time';
import { addDays, localDate, localMinuteOfDay, localTimeToMs, parseClock } from './time';
import { streakInfo } from './streak';

export type NotificationKind = 'streak-at-risk' | 'daily-reminder' | 'review-due';

export interface NotificationPrefs {
  enabled: boolean;
  /** Local "HH:MM" for the daily reminder. */
  reminderTime: string;
  /** Local "HH:MM" window with no notifications. May wrap midnight (22:00 to 08:00). */
  quietHours: { start: string; end: string } | null;
  tz: TimeZoneSpec;
  /** Max notifications per local day. Default 2 (docs: one daily plus the evening streak nudge). */
  maxPerDay?: number;
  /** Consecutive notifications the player did not open (the app tracks this). */
  ignoredInARow?: number;
}

export interface PlannedNotification {
  kind: NotificationKind;
  /** Epoch ms to deliver. */
  at: number;
  /** Local date it belongs to. */
  date: string;
  /** Stable id so the scheduler can replace instead of duplicate. */
  key: string;
  /** Rotates through story-flavored copy; the app maps (kind, variant) to a line. */
  variant: number;
}

export const DEFAULT_MAX_PER_DAY = 2;
/** After this many ignored notifications in a row everything pauses (docs 01 section 6). */
export const PAUSE_AFTER_IGNORED = 3;
/** Evening streak-at-risk nudge, local time. */
export const STREAK_NUDGE_MINUTE = 19 * 60 + 30;
/** Review-due nudge, local time, and the minimum due cards that justify it. */
export const REVIEW_NUDGE_MINUTE = 12 * 60 + 30;
export const REVIEW_DUE_MIN = 5;
/** How far ahead to plan. */
export const PLAN_HORIZON_DAYS = 2;
/** Notifications of the same day closer than this are not both sent. */
const MIN_GAP_MS = 2 * 3_600_000;

const PRIORITY: Record<NotificationKind, number> = { 'daily-reminder': 0, 'streak-at-risk': 1, 'review-due': 2 };

function inQuiet(minute: number, q: { start: number; end: number }): boolean {
  if (q.start === q.end) return false;
  return q.start < q.end ? minute >= q.start && minute < q.end : minute >= q.start || minute < q.end;
}

function variantFor(date: string, kind: NotificationKind): number {
  let h = 0;
  for (const ch of `${date}|${kind}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 4;
}

/**
 * Next notifications to schedule, soonest first. Pure: no delivery here.
 *  - daily reminder at the chosen time when the goal is not met (future days assume not met)
 *  - streak-at-risk nudge in the evening when a streak is alive and the goal is not met
 *  - review-due nudge when enough reviews are due
 * Rules: at most `maxPerDay` per local day (the player's own reminder wins, then the streak nudge, then review),
 * nothing inside quiet hours, a gap between two same-day sends, one per day after an ignored nudge,
 * and nothing at all after 3 ignored in a row. Tone and copy are the app's concern.
 */
export function planNotifications(state: PlayerState, prefs: NotificationPrefs, now: number): PlannedNotification[] {
  if (!prefs.enabled) return [];
  const ignored = prefs.ignoredInARow ?? 0;
  if (ignored >= PAUSE_AFTER_IGNORED) return [];
  const reminder = parseClock(prefs.reminderTime);
  if (reminder === null) return [];
  const qs = prefs.quietHours ? parseClock(prefs.quietHours.start) : null;
  const qe = prefs.quietHours ? parseClock(prefs.quietHours.end) : null;
  const quiet = qs !== null && qe !== null ? { start: qs, end: qe } : null;
  const perDay = Math.max(0, Math.min(prefs.maxPerDay ?? DEFAULT_MAX_PER_DAY, ignored > 0 ? 1 : Infinity));

  const tz = prefs.tz;
  const info = streakInfo({ ...state, settings: { ...state.settings, tz } }, now);
  const today = localDate(now, tz);
  const dueCards = (at: number) => Object.values(state.cards).filter((c) => c.due <= at).length;

  const out: PlannedNotification[] = [];
  for (let i = 0; i < PLAN_HORIZON_DAYS; i++) {
    const date = addDays(today, i);
    const goalMet = i === 0 && info.todayDone;
    if (goalMet) continue;
    const cands: { kind: NotificationKind; minute: number }[] = [{ kind: 'daily-reminder', minute: reminder }];
    // A streak is alive today if at risk now; tomorrow it is alive if it is alive today and today ends done or not.
    const streakAlive = i === 0 ? info.atRisk : info.current > 0 || info.todayDone;
    if (streakAlive) cands.push({ kind: 'streak-at-risk', minute: STREAK_NUDGE_MINUTE });
    const at12 = localTimeToMs(date, REVIEW_NUDGE_MINUTE, tz);
    if (dueCards(at12) >= REVIEW_DUE_MIN && perDay > 1) cands.push({ kind: 'review-due', minute: REVIEW_NUDGE_MINUTE });

    const day: PlannedNotification[] = [];
    for (const c of cands.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind])) {
      if (day.length >= perDay) break;
      const at = localTimeToMs(date, c.minute, tz);
      if (at <= now) continue;
      if (quiet && inQuiet(localMinuteOfDay(at, tz), quiet)) continue;
      if (day.some((d) => Math.abs(d.at - at) < MIN_GAP_MS)) continue;
      day.push({ kind: c.kind, at, date, key: `${date}:${c.kind}`, variant: variantFor(date, c.kind) });
    }
    out.push(...day);
  }
  return out.sort((a, b) => a.at - b.at);
}

