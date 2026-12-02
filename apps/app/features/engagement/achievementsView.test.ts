import { buildAchievementCatalog, initialState, replay, type GameEvent } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { achievementCounts, achievementGrid, toastsFor, TOAST_WINDOW_MS } from './achievementsView';
import { worldSizesOf } from '../progress/worlds';

const T0 = Date.UTC(2026, 4, 20, 12);
const ev = (id: string, at: number, levelId: string, stars: 1 | 2 | 3 = 2): GameEvent => ({ id, at, type: 'LevelCompleted', levelId, stars, xp: 20 });

describe('achievement grid', () => {
  const catalog = buildAchievementCatalog({ w0: 2 });
  it('fresh player: everything locked, with a plain hint and no date', () => {
    const grid = achievementGrid(initialState(), catalog);
    expect(grid.every((c) => !c.unlocked && c.date === null && c.hint.length > 0)).toBe(true);
    expect(achievementCounts(grid)).toEqual({ unlocked: 0, total: catalog.length });
  });
  it('unlocked ones come first, with the local date they unlocked', () => {
    const s = replay([ev('a', T0, 'w0.a', 3)], initialState(), { catalog });
    const grid = achievementGrid(s, catalog);
    const first = grid[0]!;
    expect(first.unlocked).toBe(true);
    expect(first.date).toBe('2026-05-20');
    expect(grid.filter((c) => c.unlocked).map((c) => c.id)).toEqual(expect.arrayContaining(['first-level', 'perfect-1']));
    const lockedStart = grid.findIndex((c) => !c.unlocked);
    expect(grid.slice(lockedStart).every((c) => !c.unlocked)).toBe(true);
  });
  it('uses the player calendar for the date', () => {
    const late = Date.UTC(2026, 4, 20, 23, 30);
    const s = replay([{ id: 'tz', at: late - 1, type: 'TimezoneChanged', tz: 120 }, ev('a', late, 'w0.a')], initialState(), { catalog });
    expect(achievementGrid(s, catalog).find((c) => c.id === 'first-level')!.date).toBe('2026-05-21');
  });
});

describe('toastsFor', () => {
  const catalog = buildAchievementCatalog({ w0: 2 });
  it('names the new unlocks of one step, in catalog order', () => {
    const prev = initialState();
    const next = replay([ev('a', T0, 'w0.a', 3)], initialState(), { catalog });
    const toasts = toastsFor(prev, next, T0 + 1000, catalog);
    expect(toasts.map((t) => t.id)).toEqual(['first-level', 'perfect-1']);
    expect(toasts[0]).toMatchObject({ title: 'Ground broken', bytes: 5 });
  });
  it('nothing new, nothing to say', () => {
    const s = replay([ev('a', T0, 'w0.a')], initialState(), { catalog });
    expect(toastsFor(s, s, T0, catalog)).toEqual([]);
    const more = replay([ev('a', T0, 'w0.a'), ev('b', T0 + 10, 'w0.a')], initialState(), { catalog });
    expect(toastsFor(s, more, T0 + 10, catalog)).toEqual([]);
  });
  it('old unlocks that arrive later (a sync pull) stay quiet', () => {
    const next = replay([ev('a', T0, 'w0.a')], initialState(), { catalog });
    expect(toastsFor(initialState(), next, T0 + TOAST_WINDOW_MS + 1, catalog)).toEqual([]);
    expect(toastsFor(initialState(), next, T0 + TOAST_WINDOW_MS, catalog)).toHaveLength(1);
  });
});

describe('worldSizesOf', () => {
  it('counts levels per world', () => {
    expect(worldSizesOf({ a: { world: 'w0' }, b: { world: 'w0' }, c: { world: 'w1' } })).toEqual({ w0: 2, w1: 1 });
  });
});
