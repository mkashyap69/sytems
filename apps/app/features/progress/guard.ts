// Pure: decides whether a level may be opened. Locked levels show a friendly screen instead.
import { levelStatuses, type Curriculum, type PlayerState } from '@stackopolis/game-core/core';

export type LevelAccess =
  | { allowed: true }
  | {
      allowed: false;
      /** The level the player should finish first (the one just before this level), if any. */
      previousId: string | null;
      /** The level that is open right now, if any. */
      nextUnlockedId: string | null;
    };

/** True for dev builds and for links that carry `?dev=1`. */
export function devOverride(isDev: boolean, param: string | string[] | undefined): boolean {
  const v = Array.isArray(param) ? param[0] : param;
  return isDev || v === '1';
}

export function levelAccess(curriculum: Curriculum, state: PlayerState, levelId: string, dev: boolean, never: ReadonlySet<string> = new Set()): LevelAccess {
  if (dev) return { allowed: true };
  const st = levelStatuses(curriculum, state, never);
  // Unknown levels are not this guard's business (the screen shows its own "no such level").
  if (st[levelId] !== 'locked') return { allowed: true };
  const flat = curriculum.flatMap((w) => w.chapters.flatMap((c) => c.levels.map((l) => l.id)));
  const at = flat.indexOf(levelId);
  const previousId = at > 0 ? flat[at - 1]! : null;
  const nextUnlockedId = flat.find((id) => st[id] === 'unlocked') ?? null;
  return { allowed: false, previousId, nextUnlockedId };
}
