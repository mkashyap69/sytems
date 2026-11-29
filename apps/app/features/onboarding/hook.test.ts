import { describe, expect, it } from 'vitest';
import { hookGraph, runHook } from './hook';

describe('the onboarding hook', () => {
  it('one kitchen drops orders and a second one fixes it', () => {
    const one = runHook(false);
    const two = runHook(true);
    expect(one.errorRate).toBeGreaterThan(0.1);
    expect(two.errorRate).toBe(0);
    expect(two.p99Ms).toBeLessThan(one.p99Ms / 3);
  });
  it('is deterministic and the second kitchen hangs off the Host gate', () => {
    expect(runHook(false).p99Ms).toBe(runHook(false).p99Ms);
    expect(hookGraph(true).edges).toContainEqual({ from: 'hostgate', to: 'kitchen2' });
    expect(hookGraph(false).nodes).toHaveLength(3);
  });
});
