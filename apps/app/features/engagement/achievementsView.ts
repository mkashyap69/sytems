// Pure view models for the Achievements screen and its toasts. No React.
import {
  buildAchievementCatalog,
  newlyUnlockedAchievements,
  type Achievement,
  type PlayerState,
  type TimeZoneSpec,
} from '@stackopolis/game-core';
import { localDate } from '@stackopolis/game-core';
import { contentIndex } from '../level/content';
import { worldSizesOf } from '../progress/worlds';

/** The catalog with real level counts per world (so "district lit up" follows the content). */
export const appCatalog: readonly Achievement[] = buildAchievementCatalog(worldSizesOf(contentIndex.level));

export interface AchievementCell {
  id: string;
  title: string;
  /** Plain-words hint, shown for locked and unlocked alike. */
  hint: string;
  bytes: number;
  unlocked: boolean;
  /** "YYYY-MM-DD" in the player's calendar, or null when locked. */
  date: string | null;
}

export function achievementGrid(state: PlayerState, catalog: readonly Achievement[] = appCatalog): AchievementCell[] {
  return catalog
    .map((a) => {
      const at = state.achievements[a.id];
      return {
        id: a.id,
        title: a.title,
        hint: a.description,
        bytes: a.bytes,
        unlocked: at !== undefined,
        date: at !== undefined ? localDate(at, state.settings.tz as TimeZoneSpec) : null,
      };
    })
    // Unlocked first (newest first), then locked in catalog order.
    .map((c, i) => ({ c, i }))
    .sort((a, b) => Number(b.c.unlocked) - Number(a.c.unlocked) || (a.c.unlocked ? (b.c.date! < a.c.date! ? -1 : b.c.date! > a.c.date! ? 1 : 0) : 0) || a.i - b.i)
    .map((x) => x.c);
}

export function achievementCounts(grid: readonly AchievementCell[]): { unlocked: number; total: number } {
  return { unlocked: grid.filter((c) => c.unlocked).length, total: grid.length };
}

export interface Toast {
  id: string;
  title: string;
  bytes: number;
}

/** Window in which an unlock counts as "just now". Unlocks from older events (a sync pull, a restored log) stay quiet. */
export const TOAST_WINDOW_MS = 2 * 60_000;

/** Toasts for the step from `prev` to `next`: only fresh unlocks, in catalog order. */
export function toastsFor(prev: PlayerState, next: PlayerState, now: number, catalog: readonly Achievement[] = appCatalog): Toast[] {
  return newlyUnlockedAchievements(prev, next, catalog)
    .filter((a) => now - (next.achievements[a.id] ?? 0) <= TOAST_WINDOW_MS)
    .map((a) => ({ id: a.id, title: a.title, bytes: a.bytes }));
}
