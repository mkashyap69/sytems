import type { CacheNode, Graph, GraphNode, Scenario } from '../src';

export const client = (id = 'client'): GraphNode => ({ id, kind: 'client', plainName: 'Crowd', realName: 'Clients', capacityRps: 1e9, baseLatencyMs: 0 });
export const lb = (id = 'lb', capacityRps = 100000): GraphNode => ({ id, kind: 'loadBalancer', plainName: 'Front Gate', realName: 'Load balancer', capacityRps, baseLatencyMs: 1 });
export const server = (id: string, capacityRps = 1000): GraphNode => ({ id, kind: 'server', plainName: 'Kitchen', realName: 'App server', capacityRps, baseLatencyMs: 12 });
export const cache = (id = 'cache', hit = 0.9, tau = 5, capacityRps = 100000): CacheNode => ({ id, kind: 'cache', plainName: 'Pantry', realName: 'Cache', capacityRps, baseLatencyMs: 1, hitRatioTarget: hit, warmupTauSec: tau });
export const db = (id = 'db', capacityRps = 1000): GraphNode => ({ id, kind: 'database', plainName: 'Storeroom', realName: 'Database', capacityRps, baseLatencyMs: 16 });

export function build(servers: number, opts: { cache?: boolean; serverCap?: number; dbCap?: number; hit?: number } = {}): Graph {
  const nodes: GraphNode[] = [client(), lb()];
  const edges: Graph['edges'] = [{ from: 'client', to: 'lb' }];
  const sIds = Array.from({ length: servers }, (_, i) => `s${i + 1}`);
  for (const id of sIds) {
    nodes.push(server(id, opts.serverCap ?? 1000));
    edges.push({ from: 'lb', to: id });
  }
  nodes.push(db('db', opts.dbCap ?? 1000));
  if (opts.cache) {
    nodes.push(cache('cache', opts.hit ?? 0.9));
    edges.push({ from: 'cache', to: 'db' });
    for (const id of sIds) edges.push({ from: id, to: 'cache' });
  } else {
    for (const id of sIds) edges.push({ from: id, to: 'db' });
  }
  return { nodes, edges };
}

export function scenario(readRps: number, writeRps = 0, extra: Partial<Scenario> = {}): Scenario {
  return { durationSec: 60, traffic: { readRps, writeRps, curve: 'steady' }, events: [], ...extra };
}
