// Pure: turns a sim-engine Graph (or authored graph spec) into positions for the City and the Map.
import type { GraphSpec, NodeKind, NodeSpec } from '@stackopolis/sim-engine';

export const COLORS = {
  read: '#E8473B',
  write: '#2563EB',
  queue: '#16A34A',
  copy: '#7C3AED',
  alert: '#F5B700',
} as const;

/** Columns left to right, as in the request path. */
export const COLUMNS: NodeKind[] = ['client', 'loadBalancer', 'server', 'cache', 'database'];
/** City x per kind (ground plane). */
export const COLUMN_X: Record<NodeKind, number> = { client: -14, loadBalancer: -9, server: -2.5, cache: 4.2, database: 12 };
/** Map x per kind (0..100). */
export const COLUMN_MX: Record<NodeKind, number> = { client: 10, loadBalancer: 29, server: 50, cache: 71, database: 90 };
/** Map y of a column's centre. The cache sits above the main line so misses read as a detour. */
export const COLUMN_MY: Record<NodeKind, number> = { client: 50, loadBalancer: 50, server: 50, cache: 25, database: 50 };

const CITY_SPACING = 5;
/** Wider gap for buildings of one kind that are shown side by side with nothing else to read (the onboarding hook). */
export const WIDE_CITY_SPACING = 8;
const MAP_SPACING = 18;

export interface LayoutNode {
  id: string;
  kind: NodeKind;
  plainName: string;
  realName: string;
  /** City ground position. */
  x: number;
  z: number;
  /** Map position, 0..100. */
  mx: number;
  my: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
  /** Carries read requests (red road). */
  reads: boolean;
  /** Carries write requests (blue road). */
  writes: boolean;
  /** Cache to database: the detour reads take on a miss. */
  miss: boolean;
}

export interface Slot {
  kind: NodeKind;
  /** The node that will feed the new building, and the one behind it. */
  afterId: string;
  beforeId: string;
  x: number;
  z: number;
  mx: number;
  my: number;
}

export interface Layout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
}

export function layoutGraph(graph: GraphSpec, citySpacing: number = CITY_SPACING): Layout {
  const nodes: LayoutNode[] = [];
  for (const kind of COLUMNS) {
    const col = graph.nodes.filter((n) => n.kind === kind);
    col.forEach((n, i) => {
      const off = i - (col.length - 1) / 2;
      nodes.push({
        id: n.id,
        kind,
        plainName: n.plainName,
        realName: n.realName,
        x: COLUMN_X[kind],
        z: off * citySpacing,
        mx: COLUMN_MX[kind],
        my: COLUMN_MY[kind] + off * MAP_SPACING,
      });
    });
  }
  const kindOf = new Map(nodes.map((n) => [n.id, n.kind]));
  const edges: LayoutEdge[] = [];
  for (const e of graph.edges) {
    const a = kindOf.get(e.from);
    const b = kindOf.get(e.to);
    if (!a || !b) continue;
    const serverHasCache = graph.edges.some((o) => o.from === e.from && kindOf.get(o.to) === 'cache');
    let reads = true;
    let writes = true;
    if (a === 'server' && b === 'cache') writes = false;
    else if (a === 'server' && b === 'database' && serverHasCache) reads = false;
    else if (a === 'cache' && b === 'database') writes = false;
    edges.push({ from: e.from, to: e.to, reads, writes, miss: a === 'cache' && b === 'database' });
  }
  return { nodes, edges };
}

/** Empty lot for a kind the player can place. Only the cache has a slot today (server to database). */
export function findSlot(graph: GraphSpec, kind: NodeKind): Slot | null {
  if (kind !== 'cache') return null;
  if (graph.nodes.some((n) => n.kind === 'cache')) return null;
  const kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]));
  const link = graph.edges.find((e) => kinds.get(e.from) === 'server' && kinds.get(e.to) === 'database');
  if (!link) return null;
  return {
    kind,
    afterId: link.from,
    beforeId: link.to,
    x: COLUMN_X.cache,
    z: 0,
    mx: COLUMN_MX.cache,
    my: COLUMN_MY.cache,
  };
}

/** Puts a node into a slot: server to node to database. The direct edge stays, so writes go straight through. */
export function placeInSlot(graph: GraphSpec, slot: Slot, node: NodeSpec): GraphSpec {
  return {
    nodes: [...graph.nodes, node],
    edges: [...graph.edges, { from: slot.afterId, to: node.id }, { from: node.id, to: slot.beforeId }],
  };
}

export function removeNode(graph: GraphSpec, id: string): GraphSpec {
  return {
    nodes: graph.nodes.filter((n) => n.id !== id),
    edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
  };
}

/** Buildings a request visits, in order. Reads stop at the cache when there is one; writes go to the database. */
export function routeFor(layout: Layout, kind: 'read' | 'write'): LayoutNode[] {
  const first = (k: NodeKind) => layout.nodes.find((n) => n.kind === k);
  const order: NodeKind[] =
    kind === 'read'
      ? ['client', 'loadBalancer', 'server', first('cache') ? 'cache' : 'database']
      : ['client', 'loadBalancer', 'server', 'database'];
  return order.map(first).filter((n): n is LayoutNode => n !== undefined);
}
