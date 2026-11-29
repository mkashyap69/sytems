import { describe, expect, it } from 'vitest';
import { buildGraph, buildScenario, evaluate, simulate, toSimGoal } from '../src';

const starter = {
  nodes: [
    { id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'gate', kind: 'loadBalancer', plainName: 'Host gate', realName: 'Load balancer' },
    { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    { id: 'store', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
  ],
  edges: [
    { from: 'client', to: 'gate' },
    { from: 'gate', to: 'kitchen' },
    { from: 'kitchen', to: 'store' },
  ],
} as const;

describe('content adapters', () => {
  it('fills engine numbers by kind', () => {
    const g = buildGraph(starter);
    expect(g.nodes.find((n) => n.id === 'store')!.capacityRps).toBeGreaterThan(0);
    const c = buildGraph({ nodes: [{ id: 'c', kind: 'cache', plainName: 'Shelf', realName: 'Cache' }], edges: [] });
    expect(c.nodes[0]).toMatchObject({ kind: 'cache', hitRatioTarget: 0.9 });
  });

  it('maps authored goals and drops unknown ones', () => {
    expect(toSimGoal({ p99LatencyMs: { max: 200 } })).toEqual({ type: 'p99LatencyMs', max: 200 });
    expect(toSimGoal({ noSinglePointOfFailure: true })).toEqual({ type: 'noSinglePointOfFailure' });
    expect(toSimGoal({ survives: { eventType: 'earthquake' } })).toBeUndefined();
  });

  it('runs end to end with a scenario spec', () => {
    const g = buildGraph(starter);
    const r = simulate(g, buildScenario({ readRps: 100, writeRps: 5 }), { seed: 1 });
    expect(evaluate(g, r, [{ type: 'errorRate', max: 0.5 }]).passed).toBe(true);
  });
});
