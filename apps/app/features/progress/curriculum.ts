// Pure: builds the game-core Curriculum (worlds -> chapters -> levels) from the compiled content bundle.
import type { Curriculum, CurriculumChapter, CurriculumWorld } from '@stackopolis/game-core';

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
  concepts: readonly string[];
}
export interface BundleLike {
  world: Record<string, WorldLike>;
  level: Record<string, LevelLike>;
}

/**
 * Teaching order of levels inside a chapter. The content schema has no per-level order yet, so
 * this list is the source of truth; levels not listed come after, sorted by id.
 * TODO: move to an `order` field on levels (content-schema) and delete this list.
 */
export const LEVEL_ORDER: readonly string[] = [
  'w0.order-slip',
  'w0.three-rooms',
  'w0.chef-and-roads',
  'w0.speed-ladder',
  'w0.counting-bits',
  'w0.rush-math',
  'w0.grand-opening',
  'w0.one-kitchen',
  'w0.lemonade-online',
  'w1.house-and-door',
  'w1.postcards-and-offices',
  'w1.registered-or-postcard',
  'w1.dont-flood-the-road',
  'w1.name-to-address',
  'w1.moving-day',
  'w1.ready-shelf',
];

export interface BuiltCurriculum {
  curriculum: Curriculum;
  /** Level id -> its world, chapter and concept ids. */
  levelInfo: Record<string, { worldId: string; chapterId: string; concepts: string[]; title: string }>;
  /** Concept id -> first world that teaches it. */
  worldOfConcept: Record<string, string>;
  /** Concept id -> ids of the levels teaching it. */
  levelsOfConcept: Record<string, string[]>;
}

export function buildCurriculum(bundle: BundleLike, order: readonly string[] = LEVEL_ORDER): BuiltCurriculum {
  const rank = new Map(order.map((id, i) => [id, i] as const));
  const byRank = (a: LevelLike, b: LevelLike) =>
    (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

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
