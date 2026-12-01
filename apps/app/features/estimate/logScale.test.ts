import { describe, expect, it } from 'vitest';
import { formatEstimate, fractionToValue, parseEstimate, roundSig, scaleFor, startValue, stepValue, valueToFraction } from './logScale';

const scale = { min: 1, max: 100000 };

describe('log scale', () => {
  it('maps the ends and the middle', () => {
    expect(valueToFraction(1, scale)).toBe(0);
    expect(valueToFraction(100000, scale)).toBe(1);
    expect(valueToFraction(316.2, scale)).toBeCloseTo(0.5, 2);
    expect(fractionToValue(0, scale)).toBe(1);
    expect(fractionToValue(1, scale)).toBe(100000);
  });
  it('each tenth of the way is one power of ten for a 10^5 range', () => {
    expect(valueToFraction(10, scale)).toBeCloseTo(0.2);
    expect(valueToFraction(1000, scale)).toBeCloseTo(0.6);
  });
  it('round trips to two significant digits and stays inside the scale', () => {
    for (const f of [0.1, 0.33, 0.5, 0.77, 0.95]) {
      const v = fractionToValue(f, scale);
      expect(v).toBeGreaterThanOrEqual(scale.min);
      expect(v).toBeLessThanOrEqual(scale.max);
      expect(roundSig(v)).toBe(v);
      expect(valueToFraction(v, scale)).toBeCloseTo(f, 1);
    }
    expect(valueToFraction(0, scale)).toBe(0);
    expect(valueToFraction(1e9, scale)).toBe(1);
    expect(fractionToValue(-1, scale)).toBe(1);
  });
  it('steps always move, and stop at the ends', () => {
    let v = startValue(scale);
    for (let i = 0; i < 10; i++) {
      const n = stepValue(v, scale, 1);
      expect(n).toBeGreaterThan(v);
      v = n;
    }
    expect(stepValue(100000, scale, 1)).toBe(100000);
    expect(stepValue(1, scale, -1)).toBe(1);
    expect(stepValue(500, scale, -1)).toBeLessThan(500);
  });
  it('defaults to about 30x either side of the accepted range', () => {
    expect(scaleFor({ accepted: { min: 58, max: 232 } })).toEqual({ min: 58 / 30, max: 232 * 30 });
    expect(scaleFor({ accepted: { min: 58, max: 232 }, scale })).toBe(scale);
  });
});

describe('typed estimates', () => {
  it('reads plain numbers, commas and suffixes', () => {
    expect(parseEstimate('1160')).toBe(1160);
    expect(parseEstimate('1,160')).toBe(1160);
    expect(parseEstimate(' 12.5 ')).toBe(12.5);
    expect(parseEstimate('1.2k')).toBe(1200);
    expect(parseEstimate('3 million')).toBe(3_000_000);
    expect(parseEstimate('2m')).toBe(2_000_000);
    expect(parseEstimate('1e5')).toBe(100000);
    expect(parseEstimate('.5')).toBe(0.5);
  });
  it('rejects nonsense, zero and negatives', () => {
    for (const t of ['', 'abc', '0', '-5', '12 pears', '1..2', 'k']) expect(parseEstimate(t)).toBeNull();
  });
  it('prints big numbers in plain words', () => {
    expect(formatEstimate(116)).toBe('116');
    expect(formatEstimate(1160)).toBe('1,160');
    expect(formatEstimate(3_400_000)).toBe('3.4 million');
    expect(formatEstimate(2_000_000_000)).toBe('2 billion');
    expect(formatEstimate(12.345)).toBe('12.3');
  });
});
