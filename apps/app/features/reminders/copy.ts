// Words for each planned reminder: plain first, city metaphor second. No emoji. The planner picks (kind, variant);
// variant is 0..3 and rotates by date so the same line does not repeat daily.
import type { NotificationKind } from '@stackopolis/game-core/notifications';
import { k, t } from '../i18n';

export interface ReminderCopy {
  title: string;
  body: string;
}

const COPY: Record<NotificationKind, readonly (readonly [string, string])[]> = {
  'daily-reminder': [
    [k('services.reminder.daily0.title'), k('services.reminder.daily0.body')],
    [k('services.reminder.daily1.title'), k('services.reminder.daily1.body')],
    [k('services.reminder.daily2.title'), k('services.reminder.daily2.body')],
    [k('services.reminder.daily3.title'), k('services.reminder.daily3.body')],
  ],
  'streak-at-risk': [
    [k('services.reminder.streak0.title'), k('services.reminder.streak0.body')],
    [k('services.reminder.streak1.title'), k('services.reminder.streak1.body')],
    [k('services.reminder.streak2.title'), k('services.reminder.streak2.body')],
    [k('services.reminder.streak3.title'), k('services.reminder.streak3.body')],
  ],
  'review-due': [
    [k('services.reminder.review0.title'), k('services.reminder.review0.body')],
    [k('services.reminder.review1.title'), k('services.reminder.review1.body')],
    [k('services.reminder.review2.title'), k('services.reminder.review2.body')],
    [k('services.reminder.review3.title'), k('services.reminder.review3.body')],
  ],
};

export const VARIANTS = 4;

export function reminderCopy(kind: NotificationKind, variant: number): ReminderCopy {
  const list = COPY[kind];
  const [title, body] = list[((variant % list.length) + list.length) % list.length]!;
  return { title: t(title), body: t(body) };
}
