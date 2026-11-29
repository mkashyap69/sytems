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

  it('survives crash: fails with one server, passes with two', () => {
    const mk = (servers: string[]) => ({
      nodes: [
        { id: 'client', kind: 'client', plainName: 'C', realName: 'Clients' },
        ...servers.map((id) => ({ id, kind: 'server' as const, plainName: id, realName: 'App server' })),
      ],
      edges: servers.map((id) => ({ from: 'client', to: id })),
    }) as const;
    const scenario = buildScenario({
      readRps: 300,
      writeRps: 20,
      events: [{ atSec: 8, type: 'crash', target: 's1' }],
    });
    expect(scenario.events).toEqual([{ atSec: 8, type: 'crash', target: 's1' }]);
    const goals = [{ type: 'survives', eventType: 'crash' }] as const;
    const one = buildGraph(mk(['s1']));
    expect(evaluate(one, simulate(one, scenario, { seed: 1 }), [...goals]).passed).toBe(false);
    const two = buildGraph(mk(['s1', 's2']));
    expect(evaluate(two, simulate(two, scenario, { seed: 1 }), [...goals]).passed).toBe(true);
  });
});
