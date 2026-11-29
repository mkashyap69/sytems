export type NodeKind = 'client' | 'loadBalancer' | 'server' | 'cache' | 'database';

interface NodeBase {
  id: string;
  /** City-metaphor name, e.g. "Kitchen". */
  plainName: string;
  /** Real term, e.g. "App server". */
  realName: string;
  capacityRps: number;
  baseLatencyMs: number;
  /** Stylized monthly price. Defaults by kind when omitted. */
  costPerMonth?: number;
}

export interface ClientNode extends NodeBase { kind: 'client' }
export interface LoadBalancerNode extends NodeBase { kind: 'loadBalancer' }
export interface ServerNode extends NodeBase { kind: 'server' }
export interface CacheNode extends NodeBase {
  kind: 'cache';
  hitRatioTarget: number;
  warmupTauSec: number;
}
export interface DatabaseNode extends NodeBase { kind: 'database' }

export type GraphNode = ClientNode | LoadBalancerNode | ServerNode | CacheNode | DatabaseNode;

export interface Edge { from: string; to: string }

export interface Graph { nodes: GraphNode[]; edges: Edge[] }

export type TrafficCurve = 'steady' | 'spike' | 'ramp';

export interface Scenario {
  durationSec: number;
  /** Simulated milliseconds per tick. Default 100. */
  tickMs?: number;
  traffic: {
    readRps: number;
    writeRps: number;
    curve: TrafficCurve;
    spike?: { atSec: number; durationSec: number; multiplier: number };
  };
  events: ScenarioEvent[];
}

export type ScenarioEventType = 'crash' | 'recover' | 'latency';

export interface ScenarioEvent {
  atSec: number;
  type: ScenarioEventType;
  target: string;
  extraLatencyMs?: number;
}

export interface NodeMetrics {
  arrivalRps: number;
  /** arrival / capacity; may exceed 1. 0 when crashed. */
  utilization: number;
  latencyMs: number;
  errorRate: number;
  /** Caches only. */
  hitRatio?: number;
  up: boolean;
}

export interface GlobalMetrics {
  /** Offered requests per second. */
  rps: number;
  /** Successfully completed requests per second. */
  servedRps: number;
  p50: number;
  p95: number;
  p99: number;
  errorRate: number;
}

export interface TickMetrics {
  tick: number;
  tSec: number;
  global: GlobalMetrics;
  nodes: Record<string, NodeMetrics>;
}

export interface PipHop {
  nodeId: string;
  latencyMs: number;
  outcome: 'ok' | 'hit' | 'miss' | 'error';
}

export interface Pip {
  atSec: number;
  kind: 'read' | 'write';
  hops: PipHop[];
  totalMs: number;
  outcome: 'delivered' | 'dropped';
}

export interface NodeSummary {
  avgUtilization: number;
  peakUtilization: number;
  peakAtSec: number;
}

export interface RunSummary {
  /** Highest per-tick p50/p95/p99 after a 10% warm-up grace period. */
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  /** Overall share of offered requests that failed. */
  errorRate: number;
  peakErrorRate: number;
  costPerMonth: number;
  perNode: Record<string, NodeSummary>;
}

export interface SimResult {
  seed: number;
  tickMs: number;
  durationSec: number;
  scenario: Scenario;
  ticks: TickMetrics[];
  summary: RunSummary;
  pips: Pip[];
}

export type Goal =
  | { type: 'p99LatencyMs'; max: number }
  | { type: 'errorRate'; max: number }
  | { type: 'readPathIncludes'; kind: NodeKind }
  | { type: 'noSinglePointOfFailure' }
  | { type: 'survives'; eventType: ScenarioEventType }
  | { type: 'budget'; maxCost: number };

export interface GoalResult {
  goal: Goal;
  passed: boolean;
  actual: number | boolean;
}

export interface Evaluation {
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  results: GoalResult[];
}
