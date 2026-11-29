import { describe, expect, it } from 'vitest';
import { describeGoal } from './goals';

describe('describeGoal', () => {
  it('shows actual values next to each goal', () => {
    expect(describeGoal({ goal: { type: 'p99LatencyMs', max: 200 }, passed: false, actual: 1659.4 })).toEqual({
      label: 'Slowest 1 in 100 orders (p99 latency) under 200 ms',
      actual: '1659 ms',
      passed: false,
    });
    expect(describeGoal({ goal: { type: 'errorRate', max: 0.01 }, passed: true, actual: 0.002 }).actual).toBe('0.2%');
    expect(describeGoal({ goal: { type: 'errorRate', max: 0.01 }, passed: false, actual: 0.16 })).toMatchObject({
      label: 'Failed orders (error rate) under 1%',
      actual: '16%',
    });
  });
  it('words the read path goal with the real term in brackets', () => {
    const line = describeGoal({ goal: { type: 'readPathIncludes', kind: 'cache' }, passed: false, actual: false });
    expect(line.label).toContain('ready shelf (cache)');
    expect(line.actual).toBe('no');
  });
});
