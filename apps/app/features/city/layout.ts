// Pure: turns a sim-engine Graph (or authored graph spec) into positions for the City and the Map.
import type { GraphSpec } from '@stackopolis/sim-engine';
import { KIND_REGISTRY, KNOWN_KINDS, kindDef } from '../canvas/kinds';

export const COLORS = {
  read: '#E8473B',
  write: '#2563EB',
  queue: '#16A34A',
  copy: '#7C3AED',
  alert: '#F5B700',
} as const;

/** Known columns left to right, as in the request path. Unknown kinds share the cache column. */
export const COLUMNS: string[] = KNOWN_KINDS;
/** City x per kind (ground plane). */
export const COLUMN_X: Record<string, number> = Object.fromEntries(Object.values(KIND_REGISTRY).map((d) => [d.kind, d.cityX]));
/** Map x per kind (0..100). */
export const COLUMN_MX: Record<string, number> = Object.fromEntries(Object.values(KIND_REGISTRY).map((d) => [d.kind, d.mapX]));
/** Map y of a column's centre. The cache sits above the main line so misses read as a detour. */
export const COLUMN_MY: Record<string, number> = Object.fromEntries(Object.values(KIND_REGISTRY).map((d) => [d.kind, d.mapY]));

const CITY_SPACING = 5;
/** Wider gap for buildings of one kind that are shown side by side with nothing else to read (the onboarding hook). */
export const WIDE_CITY_SPACING = 8;
const MAP_SPACING = 18;
const MAP_SPACING_TALL = 14;
/** The ground slab is 20 deep: keep buildings and lots within this half depth of the centre line. */
const CITY_HALF_DEPTH = 8.5;

export interface LayoutNode {
  id: string;
  kind: string;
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

/** A free lot: where the next building of this kind would go. One per palette kind, at the end of its column. */
export interface Lot {
  id: string;
  kind: string;
  plainName: string;
  realName: string;
  x: number;
  z: number;
  mx: number;
  my: number;
}

export interface Layout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  lots: Lot[];
}

export interface LayoutOptions {
  citySpacing?: number;
  /** Kinds that get a free lot (the level's palette). */
  lotKinds?: readonly string[];
}

export function layoutGraph(graph: GraphSpec, spacingOrOptions: number | LayoutOptions = CITY_SPACING): Layout {
  const opts: LayoutOptions = typeof spacingOrOptions === 'number' ? { citySpacing: spacingOrOptions } : spacingOrOptions;
  const requested = opts.citySpacing ?? CITY_SPACING;
  const lotKinds = opts.lotKinds ?? [];

  // Column of a kind: kinds can share one (unknown kinds stack in the cache column). Order by tier, then first seen.
  const columnOf = (kind: string) => kindDef(kind).column;
  const columnIds = [...new Set([...KNOWN_KINDS, ...graph.nodes.map((n) => n.kind)].map(columnOf))];
  const members = (col: string) => graph.nodes.filter((n) => columnOf(n.kind) === col);
  const lotCount = (col: string) => lotKinds.filter((k) => columnOf(k) === col).length;
  // Row offset of the j-th lot of a column: one row past the last building (the middle of an empty column).
  const lotOff = (c: string, j: number) => (members(c).length === 0 ? 0 : (members(c).length + 1) / 2) + j;
  // The farthest a building or lot sits from its column centre, in rows: (n+1)/2 with a lot after n buildings, (n-1)/2 without.
  const maxOff = Math.max(0, ...columnIds.map((c) => (lotCount(c) > 0 ? lotOff(c, lotCount(c) - 1) : (members(c).length - 1) / 2)));
  const citySpacing = Math.min(requested, maxOff > 0 ? CITY_HALF_DEPTH / maxOff : requested);
  const tallest = Math.max(1, ...columnIds.map((c) => members(c).length + lotCount(c)));
  const mapSpacing = tallest > 3 ? MAP_SPACING_TALL : MAP_SPACING;

  const nodes: LayoutNode[] = [];
  const lots: Lot[] = [];
  for (const col of columnIds) {
    const inCol = members(col);
    inCol.forEach((n, i) => {
      const off = i - (inCol.length - 1) / 2;
      const d = kindDef(n.kind);
      nodes.push({ id: n.id, kind: n.kind, plainName: n.plainName, realName: n.realName, x: d.cityX, z: off * citySpacing, mx: d.mapX, my: d.mapY + off * mapSpacing });
    });
    // A free lot goes just past the last building of its column: where the next one would stand beside its neighbours.
    lotKinds.filter((k) => columnOf(k) === col).forEach((k, j) => {
      const d = kindDef(k);
      const off = lotOff(col, j);
      lots.push({ id: `lot:${k}`, kind: k, plainName: d.plain, realName: d.real, x: d.cityX, z: off * citySpacing, mx: d.mapX, my: d.mapY + off * mapSpacing });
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
  return { nodes, edges, lots };
}

const MAP_VIEW_H = 70;

/** The viewBox grows when a column stacks more buildings than the 70-high default holds. */
export function mapViewBox(layout: Layout): { y0: number; h: number } {
  const ys = [...layout.nodes.map((n) => n.my), ...layout.lots.map((l) => l.my)];
  if (ys.length === 0) return { y0: 0, h: MAP_VIEW_H };
  const y0 = Math.min(0, Math.floor(Math.min(...ys) - 16));
  const y1 = Math.max(MAP_VIEW_H, Math.ceil(Math.max(...ys) + 16));
  return { y0, h: y1 - y0 };
}

/** Buildings a request visits, in order. Reads stop at the cache when there is one; writes go to the database. */
export function routeFor(layout: Layout, kind: 'read' | 'write'): LayoutNode[] {
  return routesFor(layout, kind)[0] ?? [];
}

/**
 * One route per building of the busiest kind, spreading over all buildings of each kind round-robin (the gate
 * splits evenly across its kitchens, so each added kitchen visibly carries Pips). Always at least one route.
 */
export function routesFor(layout: Layout, kind: 'read' | 'write'): LayoutNode[][] {
  const all = (k: string) => layout.nodes.filter((n) => n.kind === k);
  const last = kind === 'read' && all('cache').length > 0 ? 'cache' : 'database';
  const stages = ['client', 'loadBalancer', 'server', last].map(all).filter((l) => l.length > 0);
  const count = Math.max(1, ...stages.map((l) => l.length));
  return Array.from({ length: count }, (_, i) => stages.map((l) => l[i % l.length]!));
}
