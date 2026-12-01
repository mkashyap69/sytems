import { describe, expect, it } from 'vitest';
import type { EstimationSprintBeat } from '@stackopolis/content-schema';
import { canCheck, gradeSprint, scaleOf } from './estimationSprint';
import { parseEstimate } from '../../estimate/logScale';

const beat = {
  quantities: [
    { id: 'avg', answer: 116, accepted: { min: 58, max: 232 }, unit: 'orders/s', scale: { min: 1, max: 100000 } },
    { id: 'peak', answer: 350, accepted: { min: 175, max: 700 }, unit: 'orders/s' },
  ],
} as unknown as Pick<EstimationSprintBeat, 'quantities'>;

describe('estimation sprint', () => {
  it('check opens only when every quantity has a guess', () => {
    expect(canCheck(beat, {})).toBe(false);
    expect(canCheck(beat, { avg: 100 })).toBe(false);
    expect(canCheck(beat, { avg: 100, peak: undefined })).toBe(false);
    expect(canCheck(beat, { avg: 100, peak: 300 })).toBe(true);
  });
  it('uses the authored scale, else a span around the accepted range', () => {
    expect(scaleOf(beat.quantities[0]!)).toEqual({ min: 1, max: 100000 });
    expect(scaleOf(beat.quantities[1]!).min).toBeLessThan(175);
  });
  it('typed guesses map to scores: full credit inside the range', () => {
    const g = gradeSprint(beat, { avg: parseEstimate('120')!, peak: parseEstimate('0.35k')! });
    expect(g.answers).toEqual([true, true]);
    expect(g.credit).toBe(1);
    expect(g.fullCredit).toBe(2);
  });
  it('says how far off in plain words: too high by about 4x', () => {
    const g = gradeSprint(beat, { avg: 464, peak: 350 });
    expect(g.answers).toEqual([false, true]);
    expect(g.perQuantity['avg']!.feedback).toMatch(/Too high by about 4x/);
    expect(g.perQuantity['avg']!.credit).toBeGreaterThan(0);
    expect(g.perQuantity['avg']!.credit).toBeLessThan(1);
  });
  it('a missing guess scores zero', () => {
    const g = gradeSprint(beat, { avg: 116 });
    expect(g.answers).toEqual([true, false]);
    expect(g.credit).toBe(0.5);
  });
});
