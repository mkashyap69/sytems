// Web has no push yet: the same plan shows as an in-app banner once a reminder's time has passed today.
import { localDate, localTimeToMs, type PlayerState } from '@stackopolis/game-core/core';
import { planNotifications, type PlannedNotification } from '@stackopolis/game-core/notifications';
import type { ReminderSettings } from './adapter';
import { reminderCopy, type ReminderCopy } from './copy';

export interface DueBanner extends ReminderCopy {
  key: string;
  kind: PlannedNotification['kind'];
}

/**
 * The latest reminder planned for today whose time has passed and that is not dismissed. Goal met, quiet hours and the
 * daily cap all come from the planner, so the banner never shows what a phone would not have sent.
 */
export function dueBanner(state: PlayerState, settings: ReminderSettings, now: number, dismissed: ReadonlySet<string>): DueBanner | null {
  const tz = state.settings.tz;
  const today = localDate(now, tz);
  const plan = planNotifications(state, { ...settings, tz }, localTimeToMs(today, 0, tz));
  const due = plan.filter((p) => p.date === today && p.at <= now && !dismissed.has(p.key)).sort((a, b) => b.at - a.at)[0];
  return due ? { key: due.key, kind: due.kind, ...reminderCopy(due.kind, due.variant) } : null;
}
