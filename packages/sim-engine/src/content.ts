// Adapters from authored content (YAML shapes) to engine inputs.
// Types are structural so this package does not depend on content-schema.
import { NODE_KINDS, NODE_KIND_IDS, defaultNode, isNodeKind } from './registry';
import {
  SCENARIO_EVENT_TYPES,
  type CircuitBreakerConfig, type Edge, type Goal, type Graph, type GraphNode, type NodeKind, type Scenario,
  type ScenarioEvent, type ScenarioEventType, type TrafficCurve,
} from './types';

/** Engine numbers for each building kind. Content only names the kind. Derived from the registry. */
export const KIND_DEFAULTS = Object.fromEntries(
  NODE_KIND_IDS.map((k) => [k, { capacityRps: NODE_KINDS[k].defaultCapacityRps, baseLatencyMs: NODE_KINDS[k].defaultBaseLatencyMs }]),
) as Record<NodeKind, { capacityRps: number; baseLatencyMs: number }>;
export const CACHE_DEFAULTS = { hitRatioTarget: 0.9, warmupTauSec: 1.5 } as const;

/** Kind-specific settings an author may set on a node. */
export interface NodeConfigSpec {
  hitRatioTarget?: number;
  warmupTauSec?: number;
  cacheableShare?: number;
  limitRps?: number;
  mode?: 'reject' | 'drop';
  maxDepth?: number;
  replicationLagMs?: number;
  skew?: number;
  share?: number;
}

/** Which config keys each kind accepts. */
export const NODE_CONFIG_KEYS: Readonly<Record<NodeKind, readonly (keyof NodeConfigSpec)[]>> = Object.fromEntries(
  NODE_KIND_IDS.map((k) => [k, Object.keys(NODE_KINDS[k].defaultConfig) as (keyof NodeConfigSpec)[]]),
) as unknown as Record<NodeKind, readonly (keyof NodeConfigSpec)[]>;

export interface NodeSpec {
  id: string;
  kind: NodeKind;
  plainName: string;
  realName: string;
  zone?: string | undefined;
  region?: string | undefined;
  capacityRps?: number | undefined;
  baseLatencyMs?: number | undefined;
  costPerMonth?: number | undefined;
  config?: NodeConfigSpec | undefined;
}
export interface EdgeSpec {
  from: string;
  to: string;
  latencyMs?: number | undefined;
  timeoutMs?: number | undefined;
  retries?: number | undefined;
  circuitBreaker?: boolean | CircuitBreakerConfig | undefined;
}
export interface GraphSpec {
  nodes: readonly NodeSpec[];
  edges: readonly EdgeSpec[];
}

export function toSimNode(n: NodeSpec): GraphNode {
  const o: Record<string, unknown> = { plainName: n.plainName, realName: n.realName };
  if (n.capacityRps !== undefined) o.capacityRps = n.capacityRps;
  if (n.baseLatencyMs !== undefined) o.baseLatencyMs = n.baseLatencyMs;
  if (n.costPerMonth !== undefined) o.costPerMonth = n.costPerMonth;
  if (n.zone !== undefined) o.zone = n.zone;
  if (n.region !== undefined) o.region = n.region;
  for (const key of NODE_CONFIG_KEYS[n.kind]) {
    const v = n.config?.[key];
    if (v !== undefined) o[key] = v;
  }
  return defaultNode(n.kind, n.id, o);
}

export function toSimEdge(e: EdgeSpec): Edge {
  const out: Edge = { from: e.from, to: e.to };
  if (e.latencyMs !== undefined) out.latencyMs = e.latencyMs;
  if (e.timeoutMs !== undefined) out.timeoutMs = e.timeoutMs;
  if (e.retries !== undefined) out.retries = e.retries;
  if (e.circuitBreaker) out.circuitBreaker = e.circuitBreaker === true ? {} : { ...e.circuitBreaker };
  return out;
}

export function buildGraph(spec: GraphSpec): Graph {
  return { nodes: spec.nodes.map(toSimNode), edges: spec.edges.map(toSimEdge) };
}

export interface EventSpec {
  atSec: number;
  type: ScenarioEventType;
  target?: string | undefined;
  extraLatencyMs?: number | undefined;
  durationSec?: number | undefined;
  zone?: string | undefined;
  zoneB?: string | undefined;
  region?: string | undefined;
  errorRate?: number | undefined;
  share?: number | undefined;
  multiplier?: number | undefined;
}

export interface ScenarioSpec {
  readRps: number;
  writeRps: number;
  curve?: TrafficCurve;
  durationSec?: number;
  spike?: { atSec: number; durationSec: number; multiplier: number };
  events?: readonly EventSpec[];
}

export const DEFAULT_SCENARIO_SPEC: ScenarioSpec = { readRps: 300, writeRps: 20, curve: 'steady' };

export function buildScenario(spec: ScenarioSpec = DEFAULT_SCENARIO_SPEC): Scenario {
  const traffic: Scenario['traffic'] = {
    readRps: spec.readRps,
    writeRps: spec.writeRps,
    curve: spec.curve ?? 'steady',
  };
  if (spec.spike) traffic.spike = spec.spike;
  const events = (spec.events ?? []).map((e) => {
    const out: ScenarioEvent = { atSec: e.atSec, type: e.type };
    for (const key of ['target', 'extraLatencyMs', 'durationSec', 'zone', 'zoneB', 'region', 'errorRate', 'share', 'multiplier'] as const) {
      const v = e[key];
      if (v !== undefined) (out as unknown as Record<string, unknown>)[key] = v;
    }
    return out;
  });
  return { durationSec: spec.durationSec ?? 24, traffic, events };
}

/** Authored goal shape: `{ p99LatencyMs: { max: 200 } }`, `{ noSinglePointOfFailure: true }`. */
export type GoalSpec = Record<string, unknown>;

/** Returns undefined when the authored goal is not one the engine can check. */
export function toSimGoal(g: GoalSpec): Goal | undefined {
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  if ('p99LatencyMs' in g) return { type: 'p99LatencyMs', max: Number(obj(g.p99LatencyMs).max) };
  if ('errorRate' in g) return { type: 'errorRate', max: Number(obj(g.errorRate).max) };
  if ('readPathIncludes' in g) {
    const kind = obj(g.readPathIncludes).kind;
    return isNodeKind(kind) ? { type: 'readPathIncludes', kind } : undefined;
  }
  if ('noSinglePointOfFailure' in g) return { type: 'noSinglePointOfFailure' };
  if ('survives' in g) {
    const t = obj(g.survives).eventType;
    return (SCENARIO_EVENT_TYPES as readonly unknown[]).includes(t) ? { type: 'survives', eventType: t as ScenarioEventType } : undefined;
  }
  if ('queueLagSec' in g) {
    const max = num(obj(g.queueLagSec).max);
    return max === undefined ? undefined : { type: 'queueLagSec', max };
  }
  if ('staleReadRate' in g) {
    const max = num(obj(g.staleReadRate).max);
    return max === undefined ? undefined : { type: 'staleReadRate', max };
  }
  if ('monthlyCost' in g) {
    const max = num(obj(g.monthlyCost).max);
    return max === undefined ? undefined : { type: 'monthlyCost', max };
  }
  if ('availability' in g) {
    const min = num(obj(g.availability).min);
    return min === undefined ? undefined : { type: 'availability', min };
  }
  return undefined;
}
