import { describe, expect, it } from 'vitest';
import { isBossLevel, isCapstoneLevel } from './capstone';

describe('isCapstoneLevel', () => {
  it('knows the W0 and W1 capstone levels, with or without a world prefix', () => {
    expect(isCapstoneLevel('lemonade-online')).toBe(true);
    expect(isCapstoneLevel('w0.lemonade-online', 'x')).toBe(true);
    expect(isCapstoneLevel('w1.press-enter')).toBe(true);
  });
  it('knows the capstone chapters and any chapter titled Capstone', () => {
    expect(isCapstoneLevel('w2.a-box', 'typeahead')).toBe(true);
    expect(isCapstoneLevel('w2.feed', 'infinite-feed')).toBe(true);
    expect(isCapstoneLevel('w3.x', 'big', 'Capstone: the big one')).toBe(true);
  });
  it('is false for ordinary levels', () => {
    expect(isCapstoneLevel('w1.ready-shelf', 'fast-feels', 'Fast feels')).toBe(false);
    expect(isCapstoneLevel('w1.ready-shelf')).toBe(false);
  });
});

describe('isCapstoneLevel with flags', () => {
  it('a capstone flag wins, true or false', () => {
    expect(isCapstoneLevel('w3.anything', 'x', 'Plain', { capstone: true })).toBe(true);
    expect(isCapstoneLevel('w0.lemonade-online', 'x', undefined, { capstone: false })).toBe(false);
  });
  it('a boss level counts as a capstone', () => {
    expect(isCapstoneLevel('w3.boss', 'x', undefined, { boss: true })).toBe(true);
    expect(isCapstoneLevel('w3.boss', 'x', undefined, { boss: true, capstone: false })).toBe(true);
  });
  it('no flags keeps the old fallback', () => {
    expect(isCapstoneLevel('w1.press-enter', undefined, undefined, {})).toBe(true);
    expect(isCapstoneLevel('w1.ready-shelf', 'fast-feels', 'Fast feels', {})).toBe(false);
  });
});

describe('isBossLevel', () => {
  it('is true only for the boss flag', () => {
    expect(isBossLevel({ boss: true })).toBe(true);
    expect(isBossLevel({ capstone: true })).toBe(false);
    expect(isBossLevel(undefined)).toBe(false);
  });
});
