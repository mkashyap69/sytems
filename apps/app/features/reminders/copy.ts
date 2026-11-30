// Words for each planned reminder: plain first, city metaphor second. No emoji. The planner picks (kind, variant);
// variant is 0..3 and rotates by date so the same line does not repeat daily.
import type { NotificationKind } from '@stackopolis/game-core';

export interface ReminderCopy {
  title: string;
  body: string;
}

const COPY: Record<NotificationKind, readonly ReminderCopy[]> = {
  'daily-reminder': [
    { title: 'Your session is ready', body: 'A few minutes of Stackopolis keeps your streak going. Pip is waiting at the gate.' },
    { title: 'Time to build', body: 'Open the town and finish one level today. Small steps add up.' },
    { title: 'Pip has a delivery for you', body: 'Your next level is ready. Ten minutes is plenty.' },
    { title: 'Evening in Stackopolis', body: 'Pick up where you left off. The town is quiet and the lights are on.' },
  ],
  'streak-at-risk': [
    { title: 'Your streak needs you', body: 'Today is not done yet. One short level keeps it alive.' },
    { title: 'Keep the lights on', body: 'Earn a little XP before midnight and your streak carries on.' },
    { title: 'Pip is worried about your streak', body: 'You have not played today. A quick level fixes that.' },
    { title: 'Almost the end of the day', body: 'A few minutes now protects your streak.' },
  ],
  'review-due': [
    { title: 'Morning Rounds are waiting', body: 'A few cards are due. A short review keeps what you learned fresh.' },
    { title: 'Time for a quick review', body: 'Some cards are ready to review. It takes a couple of minutes.' },
    { title: 'Check the town', body: 'A few ideas are about to fade. Review them to make them stick.' },
    { title: 'Review time', body: 'Cards are due today. Two minutes keeps them sharp.' },
  ],
};

export const VARIANTS = 4;

export function reminderCopy(kind: NotificationKind, variant: number): ReminderCopy {
  const list = COPY[kind];
  return list[((variant % list.length) + list.length) % list.length]!;
}
