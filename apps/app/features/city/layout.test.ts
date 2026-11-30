import type { GraphSpec } from '@stackopolis/sim-engine';
import { describe, expect, it } from 'vitest';
import { COLUMN_X, WIDE_CITY_SPACING, layoutGraph, routeFor } from './layout';

const starter: GraphSpec = {
  nodes: [
    { id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'gate', kind: 'loadBalancer', plainName: 'Host gate', realName: 'Load balancer' },
    { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    { id: 'store', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
  ],
  edges: [
    { from: 'client', to: 'gate' },
    { from: 'gate', to: 'kitchen' },
    { from: 'kitchen', to: 'store' },
  ],
};
const shelf = { id: 'shelf', kind: 'cache', plainName: 'Ready shelf', realName: 'Cache' } as const;
const withShelf: GraphSpec = {
  nodes: [...starter.nodes, shelf],
  edges: [...starter.edges, { from: 'kitchen', to: 'shelf' }, { from: 'shelf', to: 'store' }],
};

describe('layoutGraph spacing', () => {
  const two: GraphSpec = {
    nodes: [
      { id: 'a', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
      { id: 'b', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    ],
    edges: [],
  };
  it('puts two kitchens side by side, further apart with a wider spacing, centred either way', () => {
    const gap = (l: ReturnType<typeof layoutGraph>) => Math.abs(l.nodes[0]!.z - l.nodes[1]!.z);
    expect(gap(layoutGraph(two, WIDE_CITY_SPACING))).toBe(WIDE_CITY_SPACING);
    expect(gap(layoutGraph(two, WIDE_CITY_SPACING))).toBeGreaterThan(gap(layoutGraph(two)));
    const l = layoutGraph(two, WIDE_CITY_SPACING);
    expect(l.nodes[0]!.z + l.nodes[1]!.z).toBe(0);
    expect(l.nodes[0]!.x).toBe(l.nodes[1]!.x);
  });
});

describe('layoutGraph', () => {
  it('places nodes in columns by kind, left to right', () => {
    const l = layoutGraph(starter);
    const xs = l.nodes.map((n) => n.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(l.nodes.find((n) => n.id === 'kitchen')!.x).toBe(COLUMN_X.server);
    expect(l.nodes.every((n) => n.z === 0)).toBe(true);
  });

  it('spreads several nodes of one kind across z, centred', () => {
    const g: GraphSpec = {
      nodes: [...starter.nodes, { id: 'k2', kind: 'server', plainName: 'Kitchen 2', realName: 'App server' }],
      edges: starter.edges,
    };
    const zs = layoutGraph(g).nodes.filter((n) => n.kind === 'server').map((n) => n.z);
    expect(zs[0]! + zs[1]!).toBeCloseTo(0);
    expect(zs[0]).not.toBe(zs[1]);
  });

  it('marks starter edges as both reads and writes, and drops edges to unknown nodes', () => {
    const l = layoutGraph({ ...starter, edges: [...starter.edges, { from: 'kitchen', to: 'ghost' }] });
    expect(l.edges).toHaveLength(3);
    expect(l.edges.every((e) => e.reads && e.writes)).toBe(true);
  });

  it('after placing a cache: reads go through it, writes go direct, misses are dotted', () => {
    const l = layoutGraph(withShelf);
    const edge = (a: string, b: string) => l.edges.find((e) => e.from === a && e.to === b)!;
    expect(edge('kitchen', 'shelf')).toMatchObject({ reads: true, writes: false });
    expect(edge('kitchen', 'store')).toMatchObject({ reads: false, writes: true });
    expect(edge('shelf', 'store')).toMatchObject({ reads: true, miss: true });
  });
});

describe('free lots', () => {
  const lotsOf = (g: GraphSpec, kinds: string[]) => layoutGraph(g, { lotKinds: kinds }).lots;

  it('offers no lots unless asked, and one per palette kind otherwise', () => {
    expect(layoutGraph(starter).lots).toEqual([]);
    const lots = lotsOf(starter, ['server', 'cache']);
    expect(lots.map((l) => l.kind)).toEqual(['server', 'cache']);
    expect(lots.map((l) => l.id)).toEqual(['lot:server', 'lot:cache']);
  });

  it('puts a lot in its tier column, beside the buildings already there', () => {
    const [kitchenLot, shelfLot, storeLot] = lotsOf(starter, ['server', 'cache', 'database']);
    const kitchen = layoutGraph(starter).nodes.find((n) => n.id === 'kitchen')!;
    expect(kitchenLot!.x).toBe(COLUMN_X.server);
    expect(kitchenLot!.z).toBeGreaterThan(kitchen.z + 2.4);
    expect(shelfLot).toMatchObject({ x: COLUMN_X.cache, z: 0 });
    expect(storeLot!.x).toBe(COLUMN_X.database);
  });

  it('moves along the column as it fills, without overlapping or leaving the ground', () => {
    const kitchens = (n: number): GraphSpec => ({
      nodes: [...starter.nodes, ...Array.from({ length: n }, (_, i) => ({ id: `k${i + 2}`, kind: 'server' as const, plainName: `Kitchen ${i + 2}`, realName: 'App server' }))],
      edges: starter.edges,
    });
    let lastGap = 0;
    for (const extra of [0, 1, 2, 3, 4]) {
      const l = layoutGraph(kitchens(extra), { lotKinds: ['server'] });
      const zs = l.nodes.filter((n) => n.kind === 'server').map((n) => n.z);
      const lot = l.lots[0]!;
      expect(zs).not.toContain(lot.z);
      expect(Math.min(...zs.map((z) => Math.abs(z - lot.z)))).toBeGreaterThanOrEqual(2.45);
      expect(Math.abs(lot.z)).toBeLessThanOrEqual(8.5 + 1e-9);
      expect(lot.z).toBeGreaterThanOrEqual(lastGap - 1e-9);
      lastGap = lot.z;
    }
  });

  it('keeps existing buildings where they are when lots are added', () => {
    const a = layoutGraph(withShelf).nodes;
    const b = layoutGraph(withShelf, { lotKinds: ['server', 'cache'] }).nodes;
    expect(b).toEqual(a);
  });

  it('shares a column between unregistered kinds and the cache column, and still draws them', () => {
    const g: GraphSpec = { nodes: [...starter.nodes, { id: 'q', kind: 'queue' as never, plainName: 'queue', realName: 'queue' }], edges: [] };
    const l = layoutGraph(g, { lotKinds: ['queue'] });
    expect(l.nodes.find((n) => n.id === 'q')!.x).toBe(COLUMN_X.cache);
    expect(l.lots[0]).toMatchObject({ kind: 'queue', x: COLUMN_X.cache });
  });
});

describe('routeFor', () => {
  it('reads end at the cache when present, otherwise at the database', () => {
    expect(routeFor(layoutGraph(starter), 'read').map((n) => n.id)).toEqual(['client', 'gate', 'kitchen', 'store']);
    const placed = layoutGraph(withShelf);
    expect(routeFor(placed, 'read').map((n) => n.id)).toEqual(['client', 'gate', 'kitchen', 'shelf']);
    expect(routeFor(placed, 'write').map((n) => n.id)).toEqual(['client', 'gate', 'kitchen', 'store']);
  });
});

describe('routesFor', () => {
  it('spreads routes across every kitchen behind the gate', async () => {
    const { routesFor } = await import('./layout');
    const two = layoutGraph({
      nodes: [
        { id: 'client', kind: 'client', plainName: 'C', realName: 'C' },
        { id: 'gate', kind: 'loadBalancer', plainName: 'G', realName: 'G' },
        { id: 'k1', kind: 'server', plainName: 'K', realName: 'K' },
        { id: 'k2', kind: 'server', plainName: 'K', realName: 'K' },
        { id: 'store', kind: 'database', plainName: 'S', realName: 'S' },
      ],
      edges: [],
    } as never);
    const routes = routesFor(two, 'read');
    expect(routes.map((r) => r.map((n) => n.id))).toEqual([
      ['client', 'gate', 'k1', 'store'],
      ['client', 'gate', 'k2', 'store'],
    ]);
  });
});
