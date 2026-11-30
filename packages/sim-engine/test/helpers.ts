import type { CacheNode, Graph, GraphNode, Scenario } from '../src';

export const client = (id = 'client'): GraphNode => ({ id, kind: 'client', plainName: 'Customers', realName: 'Clients', capacityRps: 1e9, baseLatencyMs: 0 });
export const lb = (id = 'lb', capacityRps = 100000): GraphNode => ({ id, kind: 'loadBalancer', plainName: 'Host gate', realName: 'Load balancer', capacityRps, baseLatencyMs: 1 });
export const server = (id: string, capacityRps = 1000): GraphNode => ({ id, kind: 'server', plainName: 'Kitchen', realName: 'App server', capacityRps, baseLatencyMs: 12 });
export const cache = (id = 'cache', hit = 0.9, tau = 5, capacityRps = 100000): CacheNode => ({ id, kind: 'cache', plainName: 'Ready shelf', realName: 'Cache', capacityRps, baseLatencyMs: 1, hitRatioTarget: hit, warmupTauSec: tau });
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

import { defaultNode } from '../src';
import type { Edge } from '../src';

export const mk = (kind: GraphNode['kind'], id: string, o: Record<string, unknown> = {}): GraphNode => defaultNode(kind, id, o);
export const e = (from: string, to: string, o: Partial<Edge> = {}): Edge => ({ from, to, ...o });
export const lastTick = <T>(a: T[]): T => a[a.length - 1]!;
/** Mean of a per-tick metric between two simulated seconds. */
export function avgBetween(r: { ticks: { tSec: number }[] }, from: number, to: number, f: (tk: never) => number): number {
  const xs = r.ticks.filter((t) => t.tSec >= from && t.tSec < to);
  return xs.reduce((s, t) => s + f(t as never), 0) / Math.max(xs.length, 1);
}
