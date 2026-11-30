// The 60-second hook: one kitchen drowns in orders, a second kitchen fixes it. Tiny hard-coded graph, no content file.
import type { GraphSpec, SimResult } from '@stackopolis/sim-engine';
import type { Engine } from '../engine/load';

/** Heavy enough that one Kitchen (1,500 requests a second) drops orders, light enough that two do not. */
export const HOOK_SCENARIO = { readRps: 2200, writeRps: 0, curve: 'steady', durationSec: 12 } as const;

const BASE: GraphSpec = {
  nodes: [
    { id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'hostgate', kind: 'loadBalancer', plainName: 'Host gate', realName: 'Load balancer' },
    { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
  ],
  edges: [
    { from: 'client', to: 'hostgate' },
    { from: 'hostgate', to: 'kitchen' },
  ],
};

export function hookGraph(secondKitchen: boolean): GraphSpec {
  if (!secondKitchen) return BASE;
  return {
    nodes: [...BASE.nodes, { id: 'kitchen2', kind: 'server', plainName: 'Kitchen', realName: 'App server' }],
    edges: [...BASE.edges, { from: 'hostgate', to: 'kitchen2' }],
  };
}

export interface HookRun {
  result: SimResult;
  errorRate: number;
  p99Ms: number;
}

/** Needs the loaded engine (see useEngine). */
export function runHook(engine: Engine, secondKitchen: boolean): HookRun {
  const { buildGraph, buildScenario, simulate } = engine;
  const graph = buildGraph(hookGraph(secondKitchen));
  const result = simulate(graph, buildScenario({ ...HOOK_SCENARIO }), { seed: 3 });
  return { result, errorRate: result.summary.errorRate, p99Ms: result.summary.p99Ms };
}
