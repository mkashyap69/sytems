import type { Graph, GraphNode, NodeKind } from './types';

/** Where a kind sits: used for palettes, layout and routing. */
export type NodeTier = 'entry' | 'edge' | 'compute' | 'async' | 'cache' | 'data' | 'storage';

/**
 * What the kind does to traffic:
 * source (makes requests), edgeCache (answers cacheable reads before the origin), limiter (sheds excess),
 * balancer (even split over live targets), compute (app logic, picks cache/data/queue/side stores),
 * buffer (queue: acks writes, holds them), drain (worker: empties a queue into data),
 * cache (hit or miss), data (primary store, shards split it by key), replica (read-only copy), sideStore (blob/search).
 */
export type RoutingRole =
  | 'source'
  | 'edgeCache'
  | 'limiter'
  | 'balancer'
  | 'compute'
  | 'buffer'
  | 'drain'
  | 'cache'
  | 'data'
  | 'replica'
  | 'sideStore';

export interface NodeKindInfo {
  kind: NodeKind;
  /** City-metaphor name. */
  plainName: string;
  /** Real term. */
  realName: string;
  tier: NodeTier;
  role: RoutingRole;
  /** One plain sentence for tooltips. */
  summary: string;
  /** Processing order and tie-break; edges must go to nodes later in the flow. */
  rank: number;
  defaultCapacityRps: number;
  defaultBaseLatencyMs: number;
  /** Stylized monthly price. */
  costPerMonth: number;
  /** Kinds this kind may connect to. The engine ignores any other edge. */
  allowedTargets: readonly NodeKind[];
  /** Defaults for kind-specific settings (the keys of node config in content). */
  defaultConfig: Readonly<Record<string, number | string>>;
}

const k = (i: NodeKindInfo) => i;

export const NODE_KINDS: Readonly<Record<NodeKind, NodeKindInfo>> = {
  client: k({
    kind: 'client', plainName: 'Customers', realName: 'Clients', tier: 'entry', role: 'source',
    summary: 'The people and apps sending requests.', rank: 0,
    defaultCapacityRps: 1e9, defaultBaseLatencyMs: 0, costPerMonth: 0,
    allowedTargets: ['cdn', 'rateLimiter', 'loadBalancer', 'server'], defaultConfig: {},
  }),
  cdn: k({
    kind: 'cdn', plainName: 'Street Kiosk', realName: 'CDN', tier: 'edge', role: 'edgeCache',
    summary: 'A kiosk near the customer that hands out copies of popular, unchanging items without a trip to the kitchen.',
    rank: 1, defaultCapacityRps: 50000, defaultBaseLatencyMs: 2, costPerMonth: 80,
    allowedTargets: ['rateLimiter', 'loadBalancer', 'server'],
    defaultConfig: { hitRatioTarget: 0.9, warmupTauSec: 1.5, cacheableShare: 0.7 },
  }),
  rateLimiter: k({
    kind: 'rateLimiter', plainName: 'Turnstile', realName: 'Rate limiter', tier: 'edge', role: 'limiter',
    summary: 'A turnstile that lets only so many requests per second through and turns the rest away.',
    rank: 2, defaultCapacityRps: 50000, defaultBaseLatencyMs: 1, costPerMonth: 30,
    allowedTargets: ['loadBalancer', 'server'],
    defaultConfig: { limitRps: 2000, mode: 'reject' },
  }),
  loadBalancer: k({
    kind: 'loadBalancer', plainName: 'Host gate', realName: 'Load balancer', tier: 'entry', role: 'balancer',
    summary: 'A host who sends each arrival to a free kitchen.', rank: 3,
    defaultCapacityRps: 20000, defaultBaseLatencyMs: 1, costPerMonth: 40,
    allowedTargets: ['rateLimiter', 'server'], defaultConfig: {},
  }),
  server: k({
    kind: 'server', plainName: 'Kitchen', realName: 'App server', tier: 'compute', role: 'compute',
    summary: 'Cooks each order; asks the pantry, storeroom, ticket rail or warehouse when it needs more.', rank: 4,
    defaultCapacityRps: 1500, defaultBaseLatencyMs: 12, costPerMonth: 120,
    allowedTargets: ['queue', 'cache', 'database', 'shard', 'objectStore', 'searchIndex'], defaultConfig: {},
  }),
  queue: k({
    kind: 'queue', plainName: 'Ticket Rail', realName: 'Queue', tier: 'async', role: 'buffer',
    summary: 'A rail of order tickets: accepts writes at once and lets workers pick them up later.', rank: 5,
    defaultCapacityRps: 20000, defaultBaseLatencyMs: 3, costPerMonth: 70,
    allowedTargets: ['worker'], defaultConfig: { maxDepth: 50000 },
  }),
  worker: k({
    kind: 'worker', plainName: 'Line Cook', realName: 'Worker', tier: 'async', role: 'drain',
    summary: 'Takes tickets off the rail and finishes the job in the storeroom.', rank: 6,
    defaultCapacityRps: 400, defaultBaseLatencyMs: 10, costPerMonth: 90,
    allowedTargets: ['database', 'shard', 'objectStore', 'searchIndex'], defaultConfig: {},
  }),
  cache: k({
    kind: 'cache', plainName: 'Ready shelf', realName: 'Cache', tier: 'cache', role: 'cache',
    summary: 'A shelf of ready answers; a hit skips the storeroom.', rank: 7,
    defaultCapacityRps: 20000, defaultBaseLatencyMs: 1, costPerMonth: 60,
    allowedTargets: ['database', 'shard'], defaultConfig: { hitRatioTarget: 0.9, warmupTauSec: 1.5 },
  }),
  shard: k({
    kind: 'shard', plainName: 'Storeroom Wing', realName: 'Database shard', tier: 'data', role: 'data',
    summary: 'One wing of a storeroom split by key; a very popular key piles up in one wing.', rank: 8,
    defaultCapacityRps: 500, defaultBaseLatencyMs: 16, costPerMonth: 200,
    allowedTargets: ['readReplica'], defaultConfig: { skew: 0 },
  }),
  database: k({
    kind: 'database', plainName: 'Storeroom', realName: 'Database', tier: 'data', role: 'data',
    summary: 'Where the records live.', rank: 8,
    defaultCapacityRps: 500, defaultBaseLatencyMs: 16, costPerMonth: 200,
    allowedTargets: ['readReplica'], defaultConfig: {},
  }),
  readReplica: k({
    kind: 'readReplica', plainName: 'Branch Library', realName: 'Read replica', tier: 'data', role: 'replica',
    summary: 'A copy that answers reads; it trails the original by a little, so it can show old data.', rank: 9,
    defaultCapacityRps: 500, defaultBaseLatencyMs: 16, costPerMonth: 150,
    allowedTargets: [], defaultConfig: { replicationLagMs: 150 },
  }),
  objectStore: k({
    kind: 'objectStore', plainName: 'Warehouse', realName: 'Object storage', tier: 'storage', role: 'sideStore',
    summary: 'Huge, cheap shelves for photos and files; roomy but slower to fetch from.', rank: 9,
    defaultCapacityRps: 5000, defaultBaseLatencyMs: 40, costPerMonth: 40,
    allowedTargets: [], defaultConfig: { share: 0.3 },
  }),
  searchIndex: k({
    kind: 'searchIndex', plainName: 'Card Catalog', realName: 'Search index', tier: 'storage', role: 'sideStore',
    summary: 'A catalog that answers "find me anything about..." without scanning the storeroom.', rank: 9,
    defaultCapacityRps: 800, defaultBaseLatencyMs: 25, costPerMonth: 180,
    allowedTargets: [], defaultConfig: { share: 0.2 },
  }),
};

export const NODE_KIND_IDS = Object.keys(NODE_KINDS) as NodeKind[];
/** Registry entries in flow order (client first), handy for palettes. */
export const NODE_KIND_LIST: readonly NodeKindInfo[] = [...NODE_KIND_IDS.map((id) => NODE_KINDS[id])].sort(
  (a, b) => a.rank - b.rank,
);

export function isNodeKind(x: unknown): x is NodeKind {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(NODE_KINDS, x);
}

/** True when the engine routes traffic along an edge between these kinds. */
export function isEdgeAllowed(from: NodeKind, to: NodeKind): boolean {
  return NODE_KINDS[from].allowedTargets.includes(to);
}

export interface EdgeIssue { from: string; to: string; message: string }

/** Connections the engine will ignore, with a plain reason. Unknown ids are reported too. */
export function validateEdges(graph: Graph): EdgeIssue[] {
  const kinds = new Map<string, NodeKind>(graph.nodes.map((n) => [n.id, n.kind]));
  const out: EdgeIssue[] = [];
  for (const e of graph.edges) {
    const a = kinds.get(e.from);
    const b = kinds.get(e.to);
    if (!a || !b) out.push({ from: e.from, to: e.to, message: `unknown node "${!a ? e.from : e.to}"` });
    else if (!isEdgeAllowed(a, b)) {
      const ok = NODE_KINDS[a].allowedTargets.map((t) => NODE_KINDS[t].realName.toLowerCase()).join(', ');
      out.push({
        from: e.from, to: e.to,
        message: `a ${NODE_KINDS[a].realName.toLowerCase()} cannot connect to a ${NODE_KINDS[b].realName.toLowerCase()}` +
          (ok ? ` (it connects to: ${ok})` : ' (nothing connects out of it)'),
      });
    }
  }
  return out;
}

/** A ready node with registry defaults and the given overrides. */
export function defaultNode(
  kind: NodeKind,
  id: string,
  overrides: Record<string, unknown> = {},
): GraphNode {
  const info = NODE_KINDS[kind];
  return {
    id,
    kind,
    plainName: info.plainName,
    realName: info.realName,
    capacityRps: info.defaultCapacityRps,
    baseLatencyMs: info.defaultBaseLatencyMs,
    ...info.defaultConfig,
    ...overrides,
  } as GraphNode;
}

export function nodeCost(n: GraphNode): number {
  return n.costPerMonth ?? NODE_KINDS[n.kind].costPerMonth;
}
