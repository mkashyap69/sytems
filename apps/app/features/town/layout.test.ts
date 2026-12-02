import type { Curriculum, LevelStatus } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { CELL, floorsFor, layoutTown, MAX_FLOORS } from './layout';

const curriculum: Curriculum = [
  { id: 'a', chapters: [{ id: 'a1', levels: [{ id: 'a1x' }, { id: 'a1y' }] }, { id: 'a2', levels: [{ id: 'a2x' }] }, { id: 'a3', levels: [{ id: 'a3x' }, { id: 'a3y' }, { id: 'a3z' }] }] },
  { id: 'b', chapters: [{ id: 'b1', levels: [{ id: 'b1x' }] }] },
];
const titles = { world: (id: string) => `World ${id}`, chapter: (_w: string, id: string) => `Chapter ${id}`, level: (id: string) => `Level ${id}` };
const statuses: Record<string, LevelStatus> = { a1x: 'completed', a1y: 'completed', a2x: 'unlocked', a3x: 'locked', a3y: 'locked', a3z: 'locked', b1x: 'locked' };
const build = (over: Partial<Parameters<typeof layoutTown>[0]> = {}) =>
  layoutTown({ curriculum, statuses, masteryOf: () => 0, nextLevelId: 'a2x', titles, ...over });

describe('layoutTown', () => {
  it('makes one district per world and one building per level, each level once', () => {
    const t = build();
    expect(t.districts.map((d) => d.id)).toEqual(['a', 'b']);
    expect(t.buildings.map((b) => b.levelId)).toEqual(['a1x', 'a1y', 'a2x', 'a3x', 'a3y', 'a3z', 'b1x']);
  });

  it('lights completed levels, glows the next one and keeps locked ones dark and closed', () => {
    const by = Object.fromEntries(build().buildings.map((b) => [b.levelId, b]));
    expect(by.a1x).toMatchObject({ lit: true, current: false, open: true });
    expect(by.a2x).toMatchObject({ lit: false, current: true, open: true });
    expect(by.a3x).toMatchObject({ lit: false, current: false, open: false });
    expect(by.a1x!.title).toBe('Level a1x');
  });

  it('counts progress per district and glows by the share done', () => {
    const [a, b] = build().districts;
    expect(a).toMatchObject({ done: 2, total: 6, current: true, open: true });
    expect(a!.glow).toBeCloseTo(2 / 6);
    expect(b).toMatchObject({ done: 0, total: 1, current: false, open: false, glow: 0 });
  });

  it('never overlaps buildings and keeps them inside their district', () => {
    const t = build();
    for (const x of t.buildings) {
      const d = t.districts.find((d) => d.id === x.worldId)!;
      expect(Math.abs(x.x - d.x)).toBeLessThanOrEqual(d.width / 2);
      expect(Math.abs(x.z - d.z)).toBeLessThanOrEqual(d.depth / 2);
    }
    for (let i = 0; i < t.buildings.length; i++)
      for (let j = i + 1; j < t.buildings.length; j++) {
        const a = t.buildings[i]!;
        const b = t.buildings[j]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(CELL - 1e-9);
      }
  });

  it('puts districts side by side without touching, centred on the origin', () => {
    const [a, b] = build().districts;
    expect(a!.x + a!.width / 2).toBeLessThan(b!.x - b!.width / 2);
    const t = build();
    const left = Math.min(...t.districts.map((d) => d.x - d.width / 2));
    const right = Math.max(...t.districts.map((d) => d.x + d.width / 2));
    expect(left + right).toBeCloseTo(0);
  });

  it('sends Pip to the next level, or home when everything is done', () => {
    const t = build();
    const target = t.buildings.find((b) => b.levelId === 'a2x')!;
    expect(t.pip).toEqual({ levelId: 'a2x', x: target.x, z: target.z });
    expect(t.focus).toEqual({ x: target.x, z: target.z });
    const done = build({ nextLevelId: null });
    expect(done.pip.levelId).toBeNull();
    expect(done.pip.x).toBe(done.districts[0]!.x);
  });

  it('grows buildings with mastery, only once completed', () => {
    const t = build({ masteryOf: (id) => (id === 'a1x' ? 3 : id === 'a1y' ? 9 : 4) });
    const by = Object.fromEntries(t.buildings.map((b) => [b.levelId, b.floors]));
    expect(by.a1x).toBe(4);
    expect(by.a1y).toBe(MAX_FLOORS);
    expect(by.a2x).toBe(1); // unlocked but not done: still one floor
    expect(by.a3x).toBe(1);
  });

  it('is deterministic and handles an empty curriculum', () => {
    expect(build()).toEqual(build());
    const empty = layoutTown({ curriculum: [], statuses: {}, masteryOf: () => 0, nextLevelId: null, titles });
    expect(empty.buildings).toEqual([]);
    expect(empty.pip).toEqual({ levelId: null, x: 0, z: 0 });
  });
});

describe('floorsFor', () => {
  it('is one floor until done, then one plus mastery, clamped', () => {
    expect(floorsFor('locked', 4)).toBe(1);
    expect(floorsFor('unlocked', 4)).toBe(1);
    expect(floorsFor('completed', 0)).toBe(1);
    expect(floorsFor('tested-out', 2.4)).toBe(3);
    expect(floorsFor('completed', -3)).toBe(1);
    expect(floorsFor('completed', 99)).toBe(MAX_FLOORS);
  });
});
