import type { PlayerState } from './types';

export interface CurriculumLevel {
  id: string;
}
export interface CurriculumChapter {
  id: string;
  levels: CurriculumLevel[];
}
export interface CurriculumWorld {
  id: string;
  chapters: CurriculumChapter[];
}
export type Curriculum = readonly CurriculumWorld[];

export type LevelStatus = 'locked' | 'unlocked' | 'completed' | 'tested-out';


/**
 * Rules: a level is unlocked when its world is open and the previous level (in world order) is done.
 * A world opens when the previous world is fully done (completed or tested out), W0 is always open.
 * Placement opens worlds up to the recommended one and waives the previous-level rule for every level
 * before and including the first level of the recommended chapter. Capstones/bosses are ordinary levels
 * and are never skipped by tested-out (they must be completed): a boss level id can be listed in
 * `neverTestedOut`.
 */
export function levelStatuses(
  curriculum: Curriculum,
  state: PlayerState,
  neverTestedOut: ReadonlySet<string> = new Set(),
): Record<string, LevelStatus> {
  const out: Record<string, LevelStatus> = {};
  const done = (lvl: string, ch: string) =>
    !!state.levels[lvl] || (!!state.testedOutChapters[ch] && !neverTestedOut.has(lvl));

  let placementWorld = -1;
  let placementGlobal = -1;
  if (state.placement) {
    let g = 0;
    curriculum.forEach((w, wi) => {
      for (const ch of w.chapters) {
        if (w.id === state.placement!.worldId && ch.id === state.placement!.chapterId && placementGlobal < 0) {
          placementWorld = wi;
          placementGlobal = g;
        }
        g += ch.levels.length;
      }
    });
  }

  let prevWorldDone = true;
  let g = 0;
  curriculum.forEach((world, wi) => {
    const open = wi === 0 || prevWorldDone || wi <= placementWorld;
    let prevDone = true;
    let worldDone = true;
    for (const ch of world.chapters) {
      for (const lvl of ch.levels) {
        const d = done(lvl.id, ch.id);
        if (state.levels[lvl.id]) out[lvl.id] = 'completed';
        else if (d) out[lvl.id] = 'tested-out';
        else if (open && (prevDone || g <= placementGlobal)) out[lvl.id] = 'unlocked';
        else out[lvl.id] = 'locked';
        prevDone = d;
        worldDone = worldDone && d;
        g++;
      }
    }
    prevWorldDone = worldDone;
  });
  return out;
}

export function isWorldOpen(curriculum: Curriculum, state: PlayerState, worldId: string): boolean {
  const world = curriculum.find((w) => w.id === worldId);
  if (!world) return false;
  const st = levelStatuses(curriculum, state);
  const first = world.chapters[0]?.levels[0];
  return first ? st[first.id] !== 'locked' : false;
}

/** First unlocked, not-yet-done level in curriculum order. */
export function nextLevel(curriculum: Curriculum, state: PlayerState): string | null {
  const st = levelStatuses(curriculum, state);
  for (const w of curriculum)
    for (const ch of w.chapters)
      for (const l of ch.levels) if (st[l.id] === 'unlocked') return l.id;
  return null;
}

export function chapterProgress(
  curriculum: Curriculum,
  state: PlayerState,
  chapterId: string,
): { done: number; total: number } | null {
  const st = levelStatuses(curriculum, state);
  for (const w of curriculum)
    for (const ch of w.chapters)
      if (ch.id === chapterId) {
        const done = ch.levels.filter((l) => st[l.id] === 'completed' || st[l.id] === 'tested-out').length;
        return { done, total: ch.levels.length };
      }
  return null;
}
