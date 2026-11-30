import type { PlayerState } from './types';

export interface Achievement {
  id: string;
  title: string;
  /** Plain words, city metaphor first. */
  description: string;
  bytes: number;
  /** Pure condition over the derived state. Unlocks are sticky once awarded. */
  condition: (state: PlayerState) => boolean;
}

/**
 * Levels per world, used for the "world complete" achievements. Update when a world gains levels.
 * It only affects when the badge unlocks; a stale number never takes a badge away.
 */
export const DEFAULT_WORLD_SIZES: Readonly<Record<string, number>> = { w0: 9, w1: 16, w2: 21 };

const levelList = (s: PlayerState) => Object.values(s.levels);
const countLevels = (s: PlayerState, pred: (l: PlayerState['levels'][string]) => boolean) => levelList(s).filter(pred).length;
const reviewCount = (s: PlayerState) => Object.values(s.cards).reduce((n, c) => n + c.reps, 0);
const worldDone = (s: PlayerState, worldId: string, size: number) =>
  size > 0 && Object.keys(s.levels).filter((id) => id.startsWith(`${worldId}.`)).length >= size;

export function buildAchievementCatalog(worldSizes: Readonly<Record<string, number>> = DEFAULT_WORLD_SIZES): Achievement[] {
  const streak = (days: number, title: string, description: string, bytes: number): Achievement => ({
    id: `streak-${days}`,
    title,
    description,
    bytes,
    condition: (s) => !!s.milestones[String(days)],
  });
  const worlds: Achievement[] = Object.entries(worldSizes).map(([id, size]) => ({
    id: `world-${id}`,
    title: `District ${id.toUpperCase()} lit up`,
    description: `Finish every level in district ${id.toUpperCase()}.`,
    bytes: 50,
    condition: (s) => worldDone(s, id, size),
  }));
  return [
    streak(7, 'Week of lights', 'Keep the streetlights on for 7 days in a row.', 10),
    streak(30, 'Month of lights', 'A 30 day streak.', 25),
    streak(100, 'Hundred nights', 'A 100 day streak.', 50),
    streak(365, 'Year-round town', 'A 365 day streak.', 100),
    {
      id: 'first-level',
      title: 'Ground broken',
      description: 'Finish your first level.',
      bytes: 5,
      condition: (s) => levelList(s).length >= 1,
    },
    {
      id: 'first-build',
      title: 'First build',
      description: 'Apply a concept correctly on the canvas for the first time.',
      bytes: 10,
      condition: (s) => s.counters.builds >= 1,
    },
    {
      id: 'first-incident',
      title: 'Night shift',
      description: 'Fix your first incident.',
      bytes: 10,
      condition: (s) => s.counters.incidents >= 1,
    },
    { id: 'levels-10', title: 'Ten levels', description: 'Finish 10 levels.', bytes: 15, condition: (s) => levelList(s).length >= 10 },
    { id: 'levels-25', title: 'Twenty-five levels', description: 'Finish 25 levels.', bytes: 30, condition: (s) => levelList(s).length >= 25 },
    {
      id: 'perfect-1',
      title: 'Spotless',
      description: 'Earn 3 stars on a level.',
      bytes: 10,
      condition: (s) => countLevels(s, (l) => l.stars >= 3) >= 1,
    },
    {
      id: 'perfect-10',
      title: 'Ten spotless',
      description: 'Earn 3 stars on 10 levels.',
      bytes: 30,
      condition: (s) => countLevels(s, (l) => l.stars >= 3) >= 10,
    },
    { id: 'reviews-10', title: 'Morning rounds', description: 'Do 10 reviews.', bytes: 10, condition: (s) => reviewCount(s) >= 10 },
    { id: 'reviews-100', title: 'Rounds regular', description: 'Do 100 reviews.', bytes: 30, condition: (s) => reviewCount(s) >= 100 },
    { id: 'reviews-500', title: 'City inspector', description: 'Do 500 reviews.', bytes: 75, condition: (s) => reviewCount(s) >= 500 },
    {
      id: 'capstone-1',
      title: 'Boss beaten',
      description: 'Finish a capstone (a full system design).',
      bytes: 25,
      condition: (s) => countLevels(s, (l) => !!l.capstone) >= 1,
    },
    {
      id: 'capstone-5',
      title: 'Five systems',
      description: 'Finish 5 capstones.',
      bytes: 75,
      condition: (s) => countLevels(s, (l) => !!l.capstone) >= 5,
    },
    {
      id: 'hard-1',
      title: 'Hard mode',
      description: 'Clear a level on Hard Mode.',
      bytes: 20,
      condition: (s) => countLevels(s, (l) => !!l.hard) >= 1,
    },
    {
      id: 'hard-5',
      title: 'Hard mode regular',
      description: 'Clear 5 levels on Hard Mode.',
      bytes: 60,
      condition: (s) => countLevels(s, (l) => !!l.hard) >= 5,
    },
    ...worlds,
  ];
}

export const ACHIEVEMENTS: readonly Achievement[] = buildAchievementCatalog();

/** Ids whose condition holds right now (a pure function of state; ignores what was awarded before). */
export function achievementsMet(state: PlayerState, catalog: readonly Achievement[] = ACHIEVEMENTS): string[] {
  return catalog.filter((a) => a.condition(state)).map((a) => a.id);
}

/** Achievements unlocked by the step from `prev` to `next`, in catalog order. */
export function newlyUnlockedAchievements(
  prev: PlayerState,
  next: PlayerState,
  catalog: readonly Achievement[] = ACHIEVEMENTS,
): Achievement[] {
  return catalog.filter((a) => next.achievements[a.id] !== undefined && prev.achievements[a.id] === undefined);
}

/** Reducer hook: award every newly met achievement (Bytes included). Returns the same object when none. */
export function awardAchievements(state: PlayerState, at: number, catalog: readonly Achievement[] = ACHIEVEMENTS): PlayerState {
  let bytes = state.bytes;
  let achievements: PlayerState['achievements'] | null = null;
  for (const a of catalog) {
    if (state.achievements[a.id] !== undefined || !a.condition(state)) continue;
    achievements ??= { ...state.achievements };
    achievements[a.id] = at;
    bytes += a.bytes;
  }
  return achievements ? { ...state, bytes, achievements } : state;
}
