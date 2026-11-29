// Adapters from authored content (YAML shapes) to engine inputs.
// Types are structural so this package does not depend on content-schema.
import type { CacheNode, Graph, GraphNode, Goal, NodeKind, Scenario, ScenarioEventType, TrafficCurve } from './types';

/** Engine numbers for each building kind. Content only names the kind. */
export const KIND_DEFAULTS: Record<NodeKind, { capacityRps: number; baseLatencyMs: number }> = {
  client: { capacityRps: 1e9, baseLatencyMs: 0 },
  loadBalancer: { capacityRps: 20000, baseLatencyMs: 1 },
  server: { capacityRps: 1500, baseLatencyMs: 12 },
  cache: { capacityRps: 20000, baseLatencyMs: 1 },
  database: { capacityRps: 500, baseLatencyMs: 16 },
};
export const CACHE_DEFAULTS = { hitRatioTarget: 0.9, warmupTauSec: 1.5 } as const;

export interface NodeSpec {
  id: string;
  kind: NodeKind;
  plainName: string;
  realName: string;
}
export interface GraphSpec {
  nodes: readonly NodeSpec[];
  edges: readonly { from: string; to: string }[];
}

export function toSimNode(n: NodeSpec): GraphNode {
  const base = { id: n.id, plainName: n.plainName, realName: n.realName, ...KIND_DEFAULTS[n.kind] };
  if (n.kind === 'cache') return { ...base, kind: 'cache', ...CACHE_DEFAULTS } satisfies CacheNode;
  return { ...base, kind: n.kind } as GraphNode;
}

export function buildGraph(spec: GraphSpec): Graph {
  return { nodes: spec.nodes.map(toSimNode), edges: spec.edges.map((e) => ({ from: e.from, to: e.to })) };
}

export interface ScenarioSpec {
  readRps: number;
  writeRps: number;
  curve?: TrafficCurve;
  durationSec?: number;
  spike?: { atSec: number; durationSec: number; multiplier: number };
  events?: readonly { atSec: number; type: ScenarioEventType; target: string; extraLatencyMs?: number }[];
}

export const DEFAULT_SCENARIO_SPEC: ScenarioSpec = { readRps: 300, writeRps: 20, curve: 'steady' };

export function buildScenario(spec: ScenarioSpec = DEFAULT_SCENARIO_SPEC): Scenario {
  const traffic: Scenario['traffic'] = {
    readRps: spec.readRps,
    writeRps: spec.writeRps,
    curve: spec.curve ?? 'steady',
  };
  if (spec.spike) traffic.spike = spec.spike;
  return { durationSec: spec.durationSec ?? 24, traffic, events: (spec.events ?? []).map((e) => ({ ...e })) };
}

/** Authored goal shape: `{ p99LatencyMs: { max: 200 } }`, `{ noSinglePointOfFailure: true }`. */
export type GoalSpec = Record<string, unknown>;

const EVENT_TYPES: ScenarioEventType[] = ['crash', 'recover', 'latency'];
const KINDS: NodeKind[] = ['client', 'loadBalancer', 'server', 'cache', 'database'];

/** Returns undefined when the authored goal is not one the engine can check. */
export function toSimGoal(g: GoalSpec): Goal | undefined {
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  if ('p99LatencyMs' in g) return { type: 'p99LatencyMs', max: Number(obj(g.p99LatencyMs).max) };
  if ('errorRate' in g) return { type: 'errorRate', max: Number(obj(g.errorRate).max) };
  if ('readPathIncludes' in g) {
    const kind = obj(g.readPathIncludes).kind;
    return KINDS.includes(kind as NodeKind) ? { type: 'readPathIncludes', kind: kind as NodeKind } : undefined;
  }
  if ('noSinglePointOfFailure' in g) return { type: 'noSinglePointOfFailure' };
  if ('survives' in g) {
    const t = obj(g.survives).eventType;
    return EVENT_TYPES.includes(t as ScenarioEventType) ? { type: 'survives', eventType: t as ScenarioEventType } : undefined;
  }
  return undefined;
}
