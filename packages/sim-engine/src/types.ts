export type NodeKind =
  | 'client'
  | 'cdn'
  | 'rateLimiter'
  | 'loadBalancer'
  | 'server'
  | 'queue'
  | 'worker'
  | 'cache'
  | 'database'
  | 'shard'
  | 'readReplica'
  | 'objectStore'
  | 'searchIndex';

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
  /** Availability zone, e.g. "a". Nodes without a zone are never hit by zone events. */
  zone?: string;
  /** Region. When omitted it is read from the zone: "us-east-a" is in region "us-east". */
  region?: string;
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

/** Edge cache. Serves `cacheableShare` of reads, `hitRatioTarget` of those once warm. */
export interface CdnNode extends NodeBase {
  kind: 'cdn';
  hitRatioTarget: number;
  warmupTauSec: number;
  cacheableShare: number;
}
/** Sheds requests above `limitRps`. `reject` answers 429 fast; `drop` silently discards. */
export interface RateLimiterNode extends NodeBase {
  kind: 'rateLimiter';
  limitRps: number;
  mode?: 'reject' | 'drop';
}
/** capacityRps is the enqueue rate; workers set the drain rate. */
export interface QueueNode extends NodeBase {
  kind: 'queue';
  maxDepth: number;
}
/** Drains a queue at capacityRps and writes to the data tier. */
export interface WorkerNode extends NodeBase { kind: 'worker' }
export interface ReadReplicaNode extends NodeBase {
  kind: 'readReplica';
  /** Typical delay before a write on the primary shows up here. */
  replicationLagMs: number;
}
/** One slice of a split database. `skew` is the share of keyed traffic that is one hot key landing here. */
export interface ShardNode extends NodeBase {
  kind: 'shard';
  skew?: number;
}
/** Blob storage. `share` of the server's traffic goes here (uploads and downloads). */
export interface ObjectStoreNode extends NodeBase {
  kind: 'objectStore';
  share?: number;
}
/** Search side-store. `share` of the server's reads are searches. */
export interface SearchIndexNode extends NodeBase {
  kind: 'searchIndex';
  share?: number;
}

export type GraphNode =
  | ClientNode
  | CdnNode
  | RateLimiterNode
  | LoadBalancerNode
  | ServerNode
  | QueueNode
  | WorkerNode
  | CacheNode
  | DatabaseNode
  | ShardNode
  | ReadReplicaNode
  | ObjectStoreNode
  | SearchIndexNode;

export interface CircuitBreakerConfig {
  /** Open when the share of failed calls passes this. Default 0.5. */
  errorThreshold?: number;
  /** Seconds to stay open before probing. Default 5. */
  openSec?: number;
}

export interface Edge {
  from: string;
  to: string;
  /** Network latency added on this hop. */
  latencyMs?: number;
  /** Caller gives up (and counts a failure) when the target is slower than this. */
  timeoutMs?: number;
  /** Extra attempts after a failure. Retries multiply load on the target. */
  retries?: number;
  circuitBreaker?: CircuitBreakerConfig;
}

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

export const SCENARIO_EVENT_TYPES = [
  'crash',
  'recover',
  'latency',
  'zoneOutage',
  'regionOutage',
  'partition',
  'trafficSpike',
  'hotKey',
  'badDeploy',
] as const;
export type ScenarioEventType = (typeof SCENARIO_EVENT_TYPES)[number];

/**
 * Which fields each event uses:
 * - crash, recover: target (node id)
 * - latency: target (node id) or zone, extraLatencyMs, optional durationSec
 * - zoneOutage: zone, optional durationSec
 * - regionOutage: region (omit for every zoned node), optional durationSec
 * - partition: zone and zoneB lose contact, optional durationSec
 * - trafficSpike: multiplier, durationSec
 * - hotKey: target (shard id), share (default 0.7), optional durationSec
 * - badDeploy: target (node id), errorRate (default 0.5), optional durationSec
 */
export interface ScenarioEvent {
  atSec: number;
  type: ScenarioEventType;
  target?: string;
  extraLatencyMs?: number;
  durationSec?: number;
  zone?: string;
  zoneB?: string;
  region?: string;
  errorRate?: number;
  share?: number;
  multiplier?: number;
}

export interface NodeMetrics {
  arrivalRps: number;
  /** arrival / capacity; may exceed 1. 0 when crashed. Rate limiters: arrival / limit. */
  utilization: number;
  latencyMs: number;
  errorRate: number;
  /** Caches and CDNs: share of reads answered here. */
  hitRatio?: number;
  up: boolean;
  /** Queues: messages waiting. */
  queueDepth?: number;
  /** Queues: seconds a new message waits before a worker reaches it. */
  lagSec?: number;
  /** Rate limiters: requests per second turned away. */
  rejectedRps?: number;
  /** Replicas: how far behind the primary, and the share of reads served that are stale. */
  replicationLagMs?: number;
  staleRate?: number;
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
  /** Requests per second turned away by rate limiters. */
  rejectedRps: number;
  /** Share of served reads that returned stale data. */
  staleReadRate: number;
  /** Worst queue lag across all queues. */
  queueLagSec: number;
  /** Total messages waiting in all queues. */
  queueDepth: number;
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
  /** Queues only. */
  peakQueueLagSec?: number;
  peakQueueDepth?: number;
  /** Rate limiters only: share of arrivals turned away over the run. */
  rejectedShare?: number;
  /** Replicas only: peak lag and overall stale share. */
  peakReplicationLagMs?: number;
  staleShare?: number;
}

/** Only edges with a timeout, retries or circuit breaker are tracked. Key is "from->to". */
export interface EdgeSummary {
  from: string;
  to: string;
  /** Highest attempts-per-request the caller sent (1 = no retries needed). */
  peakAmplification: number;
  /** Seconds the circuit breaker spent open. */
  breakerOpenSec: number;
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
  /** Share of served reads that were stale over the run. */
  staleReadRate: number;
  /** Worst queue lag seen. */
  peakQueueLagSec: number;
  /** Share of offered requests turned away by rate limiters. */
  rejectedRate: number;
  edges: Record<string, EdgeSummary>;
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
  | { type: 'budget'; maxCost: number }
  | { type: 'monthlyCost'; max: number }
  | { type: 'queueLagSec'; max: number }
  | { type: 'staleReadRate'; max: number }
  | { type: 'availability'; min: number };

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
