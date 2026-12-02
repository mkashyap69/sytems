// Pure: turns the curriculum plus the player's progress into the Town overview. Each world is a district; each level is
// a building. Chapters are small blocks of up to three buildings, laid out two per row inside the district.
//  - completed (or tested out) levels are lit; the next level glows; locked ones are faint outlines;
//  - a completed building has one floor plus one per step of mastery of the concepts it teaches (so up to five);
//  - Pip waits above the next level.
// Ground units, like features/city/layout.ts (one unit per grid cell).
import type { Curriculum, LevelStatus } from '@stackopolis/game-core/core';
import { FLOOR_HEIGHT } from './constants';

export { FLOOR_HEIGHT };

export const CELL = 3;
export const CHAPTER_GAP = 1.6;
export const DISTRICT_GAP = 4;
export const CHAPTERS_PER_ROW = 2;
export const MAX_FLOORS = 5;

export interface TownBuilding {
  levelId: string;
  worldId: string;
  chapterId: string;
  title: string;
  x: number;
  z: number;
  status: LevelStatus;
  /** Windows are on: completed or tested out. */
  lit: boolean;
  /** The next level to play: glows. */
  current: boolean;
  /** Can be opened. */
  open: boolean;
  /** 1..MAX_FLOORS: grows with mastery once completed. */
  floors: number;
}

export interface TownChapter {
  id: string;
  title: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  done: number;
  total: number;
}

export interface TownDistrict {
  id: string;
  title: string;
  /** Centre of the district's ground slab. */
  x: number;
  z: number;
  width: number;
  depth: number;
  done: number;
  total: number;
  /** 0..1: how much of the district has its lights on. */
  glow: number;
  /** The world before this one is not done enough to open it: nothing in it can be opened. */
  open: boolean;
  /** Holds the current level. */
  current: boolean;
  chapters: TownChapter[];
}

export interface TownLayout {
  districts: TownDistrict[];
  buildings: TownBuilding[];
  /** Where Pip hovers: above the next level, or the first district's centre when everything is done. */
  pip: { levelId: string | null; x: number; z: number };
  /** Ground extent of the whole town, centred on the origin. */
  bounds: { width: number; depth: number };
  /** What the camera should look at first: the current level, else the town centre. */
  focus: { x: number; z: number };
}

export interface TownInput {
  curriculum: Curriculum;
  statuses: Record<string, LevelStatus>;
  /** Mastery of what a level teaches, 0 (new) to 4 (interview-ready); fractions are fine. */
  masteryOf: (levelId: string) => number;
  nextLevelId: string | null;
  titles: { world: (id: string) => string; chapter: (worldId: string, id: string) => string; level: (id: string) => string };
}

export const isDone = (s: LevelStatus | undefined) => s === 'completed' || s === 'tested-out';

/** Floors of one building. */
export function floorsFor(status: LevelStatus, mastery: number): number {
  if (!isDone(status)) return 1;
  const step = Math.max(0, Math.min(MAX_FLOORS - 1, Math.round(mastery)));
  return 1 + step;
}

export function layoutTown(input: TownInput): TownLayout {
  const { curriculum, statuses } = input;
  const districts: TownDistrict[] = [];
  const buildings: TownBuilding[] = [];
  let cursorX = 0;

  for (const world of curriculum) {
    const cols = Math.max(1, ...world.chapters.map((c) => Math.min(3, c.levels.length)));
    const chapterW = cols * CELL;
    const chapterD = CELL;
    const perRow = Math.min(CHAPTERS_PER_ROW, Math.max(1, world.chapters.length));
    const rows = Math.max(1, Math.ceil(world.chapters.length / perRow));
    const width = perRow * chapterW + (perRow - 1) * CHAPTER_GAP + 2;
    const depth = rows * chapterD + (rows - 1) * CHAPTER_GAP + 2;
    const cx = cursorX + width / 2;
    cursorX += width + DISTRICT_GAP;

    const firstLevel = world.chapters[0]?.levels[0];
    const open = !!firstLevel && statuses[firstLevel.id] !== undefined && statuses[firstLevel.id] !== 'locked';
    const chapters: TownChapter[] = [];
    let done = 0;
    let total = 0;
    let current = false;

    world.chapters.forEach((ch, ci) => {
      const row = Math.floor(ci / perRow);
      const col = ci % perRow;
      const ox = cx - width / 2 + 1 + col * (chapterW + CHAPTER_GAP);
      const oz = -depth / 2 + 1 + row * (chapterD + CHAPTER_GAP);
      let chDone = 0;
      ch.levels.forEach((lv, li) => {
        const status = statuses[lv.id] ?? 'locked';
        const lit = isDone(status);
        if (lit) chDone++;
        const isCurrent = lv.id === input.nextLevelId;
        if (isCurrent) current = true;
        buildings.push({
          levelId: lv.id,
          worldId: world.id,
          chapterId: ch.id,
          title: input.titles.level(lv.id),
          x: ox + li * CELL + CELL / 2,
          z: oz + CELL / 2,
          status,
          lit,
          current: isCurrent,
          open: status !== 'locked',
          floors: floorsFor(status, input.masteryOf(lv.id)),
        });
      });
      done += chDone;
      total += ch.levels.length;
      chapters.push({ id: ch.id, title: input.titles.chapter(world.id, ch.id), x: ox + chapterW / 2, z: oz + chapterD / 2, width: chapterW, depth: chapterD, done: chDone, total: ch.levels.length });
    });

    districts.push({ id: world.id, title: input.titles.world(world.id), x: cx, z: 0, width, depth, done, total, glow: total === 0 ? 0 : done / total, open, current, chapters });
  }

  // Centre the whole town on the origin.
  const totalW = Math.max(0, cursorX - DISTRICT_GAP);
  const shift = totalW / 2;
  for (const d of districts) {
    d.x -= shift;
    for (const c of d.chapters) c.x -= shift;
  }
  for (const b of buildings) b.x -= shift;

  const target = buildings.find((b) => b.current);
  const home = districts[0];
  const pip = target ? { levelId: target.levelId, x: target.x, z: target.z } : { levelId: null, x: home?.x ?? 0, z: home?.z ?? 0 };
  return {
    districts,
    buildings,
    pip,
    bounds: { width: totalW, depth: Math.max(0, ...districts.map((d) => d.depth)) },
    focus: { x: pip.x, z: pip.z },
  };
}

/** Everything that decides what Town draws, as one string: a cheap memo key for the 3D scene. */
export function townSignature(t: TownLayout): string {
  return t.buildings.map((b) => `${b.levelId}:${b.status}:${b.floors}:${b.current ? 1 : 0}`).join('|');
}
