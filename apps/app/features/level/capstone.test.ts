import { describe, expect, it } from 'vitest';
import { isCapstoneLevel } from './capstone';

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
