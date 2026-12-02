import { levelStatuses, nextLevel, initialState, reduce } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import content from '../../generated/content.json';
import { buildCurriculum, type BundleLike } from './curriculum';

const bundle: BundleLike = {
  world: {
    w1: { id: 'w1', title: 'Two', order: 1, chapters: [{ id: 'b', title: 'B' }] },
    w0: { id: 'w0', title: 'One', order: 0, chapters: [{ id: 'a', title: 'A' }, { id: 'z', title: 'Z' }] },
  },
  level: {
    'w0.c': { id: 'w0.c', world: 'w0', chapter: 'a', title: 'C', order: 1, concepts: ['x'] },
    'w0.b': { id: 'w0.b', world: 'w0', chapter: 'a', title: 'B', concepts: ['x', 'y'] },
    'w0.a': { id: 'w0.a', world: 'w0', chapter: 'z', title: 'A', concepts: ['y'] },
    'w1.d': { id: 'w1.d', world: 'w1', chapter: 'b', title: 'D', concepts: ['q'] },
  },
};

describe('buildCurriculum', () => {
  it('orders worlds by order, chapters as listed, levels by order then id', () => {
    const { curriculum } = buildCurriculum(bundle);
    expect(curriculum.map((w) => w.id)).toEqual(['w0', 'w1']);
    expect(curriculum[0]!.chapters.map((c) => c.id)).toEqual(['a', 'z']);
    expect(curriculum[0]!.chapters[0]!.levels.map((l) => l.id)).toEqual(['w0.c', 'w0.b']);
  });
  it('indexes concepts', () => {
    const b = buildCurriculum(bundle);
    expect(b.worldOfConcept).toMatchObject({ x: 'w0', y: 'w0', q: 'w1' });
    expect(b.levelsOfConcept.y).toEqual(['w0.b', 'w0.a']);
    expect(b.levelInfo['w1.d']).toMatchObject({ worldId: 'w1', chapterId: 'b', concepts: ['q'] });
  });
  it('does not lose levels whose chapter is unknown to the world', () => {
    const b = buildCurriculum({ ...bundle, level: { ...bundle.level, 'w0.lost': { id: 'w0.lost', world: 'w0', chapter: 'nope', title: 'L', concepts: ['x'] } } });
    expect(b.levelInfo['w0.lost']).toBeUndefined();
  });
});

describe('the real content', () => {
  const b = buildCurriculum(content as unknown as BundleLike);
  const ids = b.curriculum.flatMap((w) => w.chapters.flatMap((c) => c.levels.map((l) => l.id)));
  it('places every compiled level exactly once', () => {
    expect([...ids].sort()).toEqual(Object.keys((content as unknown as BundleLike).level).sort());
  });
  it('every level has an order, unique within its chapter', () => {
    const seen = new Set<string>();
    for (const l of Object.values((content as unknown as BundleLike).level)) {
      expect(l.order, l.id).toBeTypeOf('number');
      const key = `${l.world}/${l.chapter}/${l.order}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });
  it('starts with the first W0 level and unlocks the next one after it', () => {
    let s = initialState();
    expect(nextLevel(b.curriculum, s)).toBe('w0.order-slip');
    s = reduce(s, { id: '1', at: 1, type: 'LevelCompleted', levelId: 'w0.order-slip', stars: 1, xp: 30 });
    const st = levelStatuses(b.curriculum, s);
    expect(st['w0.order-slip']).toBe('completed');
    expect(nextLevel(b.curriculum, s)).toBe('w0.three-rooms');
    expect(st['w1.ready-shelf']).toBe('locked');
  });
});
