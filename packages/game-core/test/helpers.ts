import type { GameEvent } from '../src';

export const DAY = 86_400_000;
/** 2025-01-06 00:00 UTC (a Monday). */
export const T0 = Date.UTC(2025, 0, 6);
let n = 0;
export const uid = () => `e${++n}`;

export function level(at: number, xp = 50, levelId = 'L' + uid(), extra: Partial<GameEvent> = {}): GameEvent {
  return { id: uid(), at, type: 'LevelCompleted', levelId, stars: 3, xp, ...extra } as GameEvent;
}
export function review(at: number, grade: 1 | 2 | 3 | 4, cardId = 'c1', conceptId = 'k1'): GameEvent {
  return { id: uid(), at, type: 'ReviewGraded', cardId, conceptId, grade };
}
export function onboard(minutes: 5 | 10 | 15 | 20, tz: string | number = 0, at = T0 - DAY): GameEvent {
  return { id: uid(), at, type: 'OnboardingCompleted', dailyGoalMinutes: minutes, tz };
}
