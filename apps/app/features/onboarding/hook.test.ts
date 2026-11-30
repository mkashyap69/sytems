import { describe, expect, it } from 'vitest';
import * as engine from '@stackopolis/sim-engine';
import { hookGraph, runHook } from './hook';

describe('the onboarding hook', () => {
  it('one kitchen drops orders and a second one fixes it', () => {
    const one = runHook(engine, false);
    const two = runHook(engine, true);
    expect(one.errorRate).toBeGreaterThan(0.1);
    expect(two.errorRate).toBe(0);
    expect(two.p99Ms).toBeLessThan(one.p99Ms / 3);
  });
  it('is deterministic and the second kitchen hangs off the Host gate', () => {
    expect(runHook(engine, false).p99Ms).toBe(runHook(engine, false).p99Ms);
    expect(hookGraph(true).edges).toContainEqual({ from: 'hostgate', to: 'kitchen2' });
    expect(hookGraph(false).nodes).toHaveLength(3);
  });
});
