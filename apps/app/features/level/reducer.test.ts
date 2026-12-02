import { describe, expect, it } from 'vitest';
import { xpForLevel } from '@stackopolis/game-core/core';
import { initLevel, levelReducer, progressOf, stepCount, type BeatLike, type LevelState } from './reducer';

const beats: BeatLike[] = [
  { type: 'story', lines: [1, 2] },
  { type: 'pictureCards', cards: [1, 2, 3] },
  { type: 'build' },
  { type: 'pocketIt' },
];
const adv = (s: LevelState) => levelReducer(s, { type: 'advance' });

describe('levelReducer', () => {
  it('counts steps per beat type', () => {
    expect(beats.map(stepCount)).toEqual([2, 3, 1, 1]);
  });

  it('steps through lines and cards before the next beat', () => {
    let s = initLevel(beats);
    s = adv(s);
    expect([s.beatIndex, s.step]).toEqual([0, 1]);
    s = adv(s);
    expect([s.beatIndex, s.step]).toEqual([1, 0]);
    s = adv(adv(adv(s)));
    expect([s.beatIndex, s.step]).toEqual([2, 0]);
  });

  it('blocks at the build beat until it is passed', () => {
    let s = initLevel(beats);
    for (let i = 0; i < 5; i++) s = adv(s);
    expect(s.beatIndex).toBe(2);
    expect(adv(s)).toBe(s);
    s = levelReducer(s, { type: 'buildResult', passed: false, stars: 0 });
    expect(adv(s).beatIndex).toBe(2);
    s = levelReducer(s, { type: 'buildResult', passed: true, stars: 2 });
    expect(adv(s).beatIndex).toBe(3);
  });

  it('keeps the best star count and finishes after the last beat', () => {
    let s = initLevel(beats);
    s = levelReducer(s, { type: 'buildResult', passed: true, stars: 3 });
    s = levelReducer(s, { type: 'buildResult', passed: true, stars: 1 });
    expect(s.stars).toBe(3);
    for (let i = 0; i < 20; i++) s = adv(s);
    expect(s.finished).toBe(true);
    expect(s.beatIndex).toBe(3);
    expect(adv(s)).toBe(s);
  });

  it('progress runs from 0 to 1', () => {
    let s = initLevel(beats);
    expect(progressOf(s)).toBe(0);
    s = adv(s);
    expect(progressOf(s)).toBeCloseTo(0.125);
    s = levelReducer(s, { type: 'buildResult', passed: true, stars: 1 });
    for (let i = 0; i < 20; i++) s = adv(s);
    expect(progressOf(s)).toBe(1);
  });

  it('restart goes back to the start', () => {
    let s = levelReducer(initLevel(beats), { type: 'buildResult', passed: true, stars: 2 });
    s = levelReducer(adv(s), { type: 'restart' });
    expect(s).toMatchObject({ beatIndex: 0, step: 0, stars: 0, buildPassed: false, finished: false });
  });

  it('xp is 10 per star plus 20 for finishing', () => {
    expect([0, 1, 2, 3].map((n) => xpForLevel(n))).toEqual([20, 30, 40, 50]);
  });
});
