import type { Graph, GraphNode, Scenario } from '@stackopolis/sim-engine';
import type { DailyScenario } from '../src';

const node = (n: Partial<GraphNode> & Pick<GraphNode, 'id' | 'kind'>): GraphNode =>
  ({ plainName: n.id, realName: n.id, capacityRps: 1000, baseLatencyMs: 10, ...n }) as GraphNode;

/** client -> lb -> N servers -> db (optionally through a cache). */
export function design(servers: number, opts: { cache?: boolean; dbCap?: number } = {}): Graph {
  const nodes: GraphNode[] = [
    node({ id: 'client', kind: 'client', capacityRps: 1e9, baseLatencyMs: 0 }),
    node({ id: 'lb', kind: 'loadBalancer', capacityRps: 100000, baseLatencyMs: 1 }),
  ];
  const edges: Graph['edges'] = [{ from: 'client', to: 'lb' }];
  const ids = Array.from({ length: servers }, (_, i) => `s${i + 1}`);
  for (const id of ids) {
    nodes.push(node({ id, kind: 'server', baseLatencyMs: 12 }));
    edges.push({ from: 'lb', to: id });
  }
  nodes.push(node({ id: 'db', kind: 'database', capacityRps: opts.dbCap ?? 1000, baseLatencyMs: 16 }));
  if (opts.cache) {
    nodes.push(node({ id: 'cache', kind: 'cache', capacityRps: 100000, baseLatencyMs: 1, hitRatioTarget: 0.9, warmupTauSec: 5 } as never));
    edges.push({ from: 'cache', to: 'db' });
    for (const id of ids) edges.push({ from: id, to: 'cache' });
  } else for (const id of ids) edges.push({ from: id, to: 'db' });
  return { nodes, edges };
}

export const sim: Scenario = { durationSec: 60, traffic: { readRps: 300, writeRps: 30, curve: 'steady' }, events: [] };

export const scenario: DailyScenario = {
  title: 'Lunch rush',
  brief: 'The queue at the counter is out of the door.',
  sim,
  goals: [
    { type: 'p99LatencyMs', max: 200 },
    { type: 'errorRate', max: 0.01 },
  ],
};
