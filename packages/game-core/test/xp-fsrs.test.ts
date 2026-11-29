import { describe, expect, it } from 'vitest';
import {
  FACTOR, fsrsReview, gradeFromAnswer, initialMemory, intervalFor, levelForXp, levelProgress, retrievability,
  xpForLevel, xpThreshold, goalXp, goalMinutes,
} from '../src';

describe('xp', () => {
  it('matches the app rule: 10 per star + 20 for finishing', () => {
    expect(xpForLevel(1)).toBe(30);
    expect(xpForLevel(3)).toBe(50);
  });
  it('level curve', () => {
    expect([1, 2, 3, 4].map(xpThreshold)).toEqual([0, 50, 150, 300]);
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(49)).toBe(1);
    expect(levelForXp(50)).toBe(2);
    expect(levelForXp(299)).toBe(3);
    expect(levelForXp(300)).toBe(4);
    expect(levelProgress(75)).toEqual({ level: 2, xpIntoLevel: 25, xpForNext: 100 });
    for (let xp = 0; xp < 20000; xp += 37) {
      const l = levelForXp(xp);
      expect(xpThreshold(l)).toBeLessThanOrEqual(xp);
      expect(xpThreshold(l + 1)).toBeGreaterThan(xp);
    }
  });
  it('daily goal tiers', () => {
    expect([5, 10, 15, 20].map((m) => goalXp(m as 5))).toEqual([20, 40, 60, 80]);
    expect(goalXp(10, true)).toBe(20);
    expect(goalMinutes(5, true)).toBe(3);
  });
});

describe('fsrs v4.5', () => {
  it('initial stability equals the default weights, difficulty from w4,w5', () => {
    expect(initialMemory(1).stability).toBeCloseTo(0.4872, 6);
    expect(initialMemory(2).stability).toBeCloseTo(1.4003, 6);
    expect(initialMemory(3).stability).toBeCloseTo(3.7145, 6);
    expect(initialMemory(4).stability).toBeCloseTo(13.8206, 6);
    expect(initialMemory(3).difficulty).toBeCloseTo(5.1618, 6);
    expect(initialMemory(1).difficulty).toBeCloseTo(5.1618 + 2 * 1.2298, 6);
    expect(initialMemory(4).difficulty).toBeCloseTo(5.1618 - 1.2298, 6);
  });
  it('retrievability is 0.9 at t = S and 1 at t = 0; interval at 90% retention equals S', () => {
    expect(retrievability(0, 10)).toBe(1);
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 10);
    expect(FACTOR).toBeCloseTo(19 / 81, 12);
    expect(intervalFor(10)).toBe(10);
    expect(intervalFor(0.4)).toBe(1);
    expect(intervalFor(1e9)).toBe(36500);
  });
  it('first review intervals', () => {
    expect(fsrsReview(null, 0, 1).intervalDays).toBe(1);
    expect(fsrsReview(null, 0, 2).intervalDays).toBe(1);
    expect(fsrsReview(null, 0, 3).intervalDays).toBe(4);
    expect(fsrsReview(null, 0, 4).intervalDays).toBe(14);
  });
  it('Good-Good-Good interval growth (reference values)', () => {
    let r = fsrsReview(null, 0, 3);
    const seen = [r.intervalDays];
    for (let i = 0; i < 3; i++) {
      r = fsrsReview(r.memory, r.intervalDays, 3);
      seen.push(r.intervalDays);
    }
    expect(seen).toEqual([4, 15, 49, 146]);
    expect(r.memory.stability).toBeCloseTo(145.6706, 3);
  });
  it('Hard < Good < Easy for the same history', () => {
    const m = fsrsReview(null, 0, 3);
    const hard = fsrsReview(m.memory, 4, 2).memory.stability;
    const good = fsrsReview(m.memory, 4, 3).memory.stability;
    const easy = fsrsReview(m.memory, 4, 4).memory.stability;
    expect(hard).toBeLessThan(good);
    expect(good).toBeLessThan(easy);
    expect(hard).toBeCloseTo(6.235, 2);
    expect(easy).toBeCloseTo(35.614, 2);
  });
  it('lapse shrinks stability, raises difficulty, flags lapse', () => {
    let r = fsrsReview(null, 0, 3);
    for (let i = 0; i < 4; i++) r = fsrsReview(r.memory, r.intervalDays, 3);
    const lapsed = fsrsReview(r.memory, r.intervalDays, 1);
    expect(lapsed.lapse).toBe(true);
    expect(lapsed.memory.stability).toBeCloseTo(12.916, 2);
    expect(lapsed.memory.stability).toBeLessThan(r.memory.stability);
    expect(lapsed.memory.difficulty).toBeGreaterThan(r.memory.difficulty);
    expect(lapsed.intervalDays).toBe(13);
  });
  it('difficulty stays in 1..10', () => {
    let m = initialMemory(1);
    for (let i = 0; i < 50; i++) m = fsrsReview(m, 1, 1).memory;
    expect(m.difficulty).toBeLessThanOrEqual(10);
    for (let i = 0; i < 80; i++) m = fsrsReview(m, 5, 4).memory;
    expect(m.difficulty).toBeGreaterThanOrEqual(1);
  });
  it('infers grade from correctness and speed', () => {
    expect(gradeFromAnswer(false, 1000)).toBe(1);
    expect(gradeFromAnswer(true, 3000)).toBe(4);
    expect(gradeFromAnswer(true, 12000)).toBe(3);
    expect(gradeFromAnswer(true, 30000)).toBe(2);
  });
});
