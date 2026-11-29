import { describe, expect, it } from 'vitest';
import {
  BENCH_WARMUP_FRAMES, benchStep, classifyFrameTime, effectiveTier, newBench, nextPref, parsePref,
  shouldShowMapBanner, tierSettings,
} from './tier';

describe('classifyFrameTime', () => {
  it('maps average frame time to a tier', () => {
    expect(classifyFrameTime(16.7)).toBe('high');
    expect(classifyFrameTime(22)).toBe('high');
    expect(classifyFrameTime(30)).toBe('mid');
    expect(classifyFrameTime(36)).toBe('mid');
    expect(classifyFrameTime(50)).toBe('low');
    expect(classifyFrameTime(NaN)).toBe('mid');
  });
});

describe('tierSettings', () => {
  it('high has shadows and 200 Pips; mid trims; low recommends the Map', () => {
    expect(tierSettings('high')).toMatchObject({ shadows: true, maxPips: 200, recommendMap: false });
    const mid = tierSettings('mid');
    expect(mid).toMatchObject({ shadows: false, maxPips: 120 });
    expect(mid.dpr[1]).toBeLessThan(tierSettings('high').dpr[1]);
    expect(tierSettings('low').recommendMap).toBe(true);
  });
  it('reduced motion means fewer Pips', () => {
    expect(tierSettings('high', true).maxPips).toBeLessThan(tierSettings('high').maxPips);
    expect(tierSettings('low', true).maxPips).toBeLessThanOrEqual(tierSettings('low').maxPips);
  });
});

describe('effectiveTier and banner', () => {
  it('manual choice wins over detection', () => {
    expect(effectiveTier('high', 'low')).toBe('high');
    expect(effectiveTier('low', 'high')).toBe('low');
    expect(effectiveTier('auto', 'low')).toBe('low');
    expect(effectiveTier('auto', null)).toBe('mid');
  });
  it('banner shows once, only for auto and low', () => {
    expect(shouldShowMapBanner({ pref: 'auto', detected: 'low', answered: false })).toBe(true);
    expect(shouldShowMapBanner({ pref: 'auto', detected: 'low', answered: true })).toBe(false);
    expect(shouldShowMapBanner({ pref: 'high', detected: 'low', answered: false })).toBe(false);
    expect(shouldShowMapBanner({ pref: 'auto', detected: 'mid', answered: false })).toBe(false);
  });
  it('pref cycles and parses safely', () => {
    expect(nextPref('auto')).toBe('high');
    expect(nextPref('high')).toBe('low');
    expect(nextPref('low')).toBe('auto');
    expect(parsePref('junk')).toBe('auto');
    expect(parsePref(null)).toBe('auto');
  });
});

describe('benchStep', () => {
  function run(dt: number) {
    let b = newBench();
    for (let i = 0; i < 2000; i++) {
      const r = benchStep(b, dt);
      b = r.bench;
      if (r.result) return { tier: r.result, frames: i + 1 };
    }
    return null;
  }
  it('skips warm-up and classifies after about 2 seconds', () => {
    const fast = run(1 / 60)!;
    expect(fast.tier).toBe('high');
    expect(fast.frames).toBeGreaterThan(BENCH_WARMUP_FRAMES + 100);
    expect(run(1 / 30)!.tier).toBe('mid');
    expect(run(1 / 15)!.tier).toBe('low');
  });
});
