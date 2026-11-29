import type { DailyGoalMinutes } from './types';
import { isWeekend } from './time';

/** Match the app's rule (apps/app/features/level/reducer): 10 per star + 20 for finishing. */
export const XP_PER_STAR = 10;
export const XP_FOR_FINISHING = 20;
export const XP_PER_REVIEW = 2;

export function xpForLevel(stars: number): number {
  return XP_PER_STAR * stars + XP_FOR_FINISHING;
}

/** Daily goal in XP for each docs goal tier (Casual 5, Regular 10, Serious 15, Intense 20 min): 4 XP per minute. */
export const XP_PER_GOAL_MINUTE = 4;

export function goalXp(minutes: DailyGoalMinutes, weekendShieldDay = false): number {
  const full = minutes * XP_PER_GOAL_MINUTE;
  return weekendShieldDay ? Math.ceil(full / 2) : full;
}

export function goalMinutes(minutes: DailyGoalMinutes, weekendShieldDay = false): number {
  return weekendShieldDay ? Math.ceil(minutes / 2) : minutes;
}

export function weekendShieldApplies(date: string, enabled: boolean): boolean {
  return enabled && isWeekend(date);
}

/** Cumulative XP needed to reach player level n (level 1 = 0 XP): 25 * n * (n - 1). L2 = 50, L3 = 150, L4 = 300. */
export function xpThreshold(level: number): number {
  return 25 * level * (level - 1);
}

export function levelForXp(xp: number): number {
  let n = Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * Math.max(0, xp)) / 25)) / 2));
  while (xpThreshold(n + 1) <= xp) n++;
  while (n > 1 && xpThreshold(n) > xp) n--;
  return n;
}

export function levelProgress(xp: number): { level: number; xpIntoLevel: number; xpForNext: number } {
  const level = levelForXp(xp);
  return { level, xpIntoLevel: xp - xpThreshold(level), xpForNext: xpThreshold(level + 1) - xpThreshold(level) };
}
