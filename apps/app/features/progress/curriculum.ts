// Pure: builds the game-core Curriculum (worlds -> chapters -> levels) from the compiled content bundle.
import type { Curriculum, CurriculumChapter, CurriculumWorld } from '@stackopolis/game-core/core';

export interface WorldLike {
  id: string;
  title: string;
  order: number;
  chapters: readonly { id: string; title: string }[];
}
export interface LevelLike {
  id: string;
  world: string;
  chapter: string;
  title: string;
  plainTitle?: string;
  /** Teaching position inside the chapter. */
  order?: number;
  concepts: readonly string[];
}
export interface BundleLike {
  world: Record<string, WorldLike>;
  level: Record<string, LevelLike>;
}

export interface BuiltCurriculum {
  curriculum: Curriculum;
  /** Level id -> its world, chapter and concept ids. */
  levelInfo: Record<string, { worldId: string; chapterId: string; concepts: string[]; title: string }>;
  /** Concept id -> first world that teaches it. */
  worldOfConcept: Record<string, string>;
  /** Concept id -> ids of the levels teaching it. */
  levelsOfConcept: Record<string, string[]>;
}

/** Levels by their `order` (missing order last), then by id. */
export function byLevelOrder(a: LevelLike, b: LevelLike): number {
  return (a.order ?? Infinity) - (b.order ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function buildCurriculum(bundle: BundleLike): BuiltCurriculum {
  const byRank = byLevelOrder;

  const levels = Object.values(bundle.level);
  const worlds = Object.values(bundle.world).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  const levelInfo: BuiltCurriculum['levelInfo'] = {};
  const worldOfConcept: Record<string, string> = {};
  const levelsOfConcept: Record<string, string[]> = {};

  const out: CurriculumWorld[] = worlds.map((w) => {
    const chapters: CurriculumChapter[] = w.chapters.map((ch) => {
      const lv = levels.filter((l) => l.world === w.id && l.chapter === ch.id).sort(byRank);
      for (const l of lv) {
        levelInfo[l.id] = { worldId: w.id, chapterId: ch.id, concepts: [...l.concepts], title: l.title };
        for (const c of l.concepts) {
          worldOfConcept[c] ??= w.id;
          (levelsOfConcept[c] ??= []).push(l.id);
        }
      }
      return { id: ch.id, levels: lv.map((l) => ({ id: l.id })) };
    });
    return { id: w.id, chapters };
  });
  return { curriculum: out, levelInfo, worldOfConcept, levelsOfConcept };
}
