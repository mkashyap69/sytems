import { initialState, reduce, type Curriculum } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { devOverride, levelAccess } from './guard';

const curriculum: Curriculum = [
  { id: 'w0', chapters: [{ id: 'a', levels: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }] }] },
];
const done = (ids: string[]) =>
  ids.reduce((s, id, i) => reduce(s, { id: `e${i}`, at: 1, type: 'LevelCompleted', levelId: id, stars: 1, xp: 30 }), initialState());

describe('levelAccess', () => {
  it('lets the open level and finished levels in', () => {
    expect(levelAccess(curriculum, initialState(), 'l1', false)).toEqual({ allowed: true });
    expect(levelAccess(curriculum, done(['l1']), 'l1', false)).toEqual({ allowed: true });
    expect(levelAccess(curriculum, done(['l1']), 'l2', false)).toEqual({ allowed: true });
  });
  it('blocks a locked level and names the level before it and the open one', () => {
    expect(levelAccess(curriculum, initialState(), 'l3', false)).toEqual({ allowed: false, previousId: 'l2', nextUnlockedId: 'l1' });
  });
  it('lets locked levels through in dev', () => {
    expect(levelAccess(curriculum, initialState(), 'l3', true)).toEqual({ allowed: true });
  });
  it('does not block unknown levels', () => {
    expect(levelAccess(curriculum, initialState(), 'nope', false)).toEqual({ allowed: true });
  });
});

describe('devOverride', () => {
  it('is on for dev builds or ?dev=1 only', () => {
    expect(devOverride(true, undefined)).toBe(true);
    expect(devOverride(false, '1')).toBe(true);
    expect(devOverride(false, ['1'])).toBe(true);
    expect(devOverride(false, '0')).toBe(false);
    expect(devOverride(false, undefined)).toBe(false);
  });
});
