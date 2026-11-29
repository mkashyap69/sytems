import type { GraphSpec } from '@stackopolis/sim-engine';
import { describe, expect, it } from 'vitest';
import { COLUMN_X, WIDE_CITY_SPACING, findSlot, layoutGraph, placeInSlot, removeNode, routeFor } from './layout';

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
    const slot = findSlot(starter, 'cache')!;
    const l = layoutGraph(placeInSlot(starter, slot, shelf));
    const edge = (a: string, b: string) => l.edges.find((e) => e.from === a && e.to === b)!;
    expect(edge('kitchen', 'shelf')).toMatchObject({ reads: true, writes: false });
    expect(edge('kitchen', 'store')).toMatchObject({ reads: false, writes: true });
    expect(edge('shelf', 'store')).toMatchObject({ reads: true, miss: true });
  });
});

describe('slots', () => {
  it('offers an empty lot for the cache between server and database, only once', () => {
    const slot = findSlot(starter, 'cache');
    expect(slot).toMatchObject({ afterId: 'kitchen', beforeId: 'store', x: COLUMN_X.cache });
    expect(findSlot(placeInSlot(starter, slot!, shelf), 'cache')).toBeNull();
  });
  it('has no slot for other kinds or without a server to database link', () => {
    expect(findSlot(starter, 'server')).toBeNull();
    expect(findSlot({ nodes: starter.nodes, edges: [] }, 'cache')).toBeNull();
  });
  it('removeNode takes its edges with it', () => {
    const placed = placeInSlot(starter, findSlot(starter, 'cache')!, shelf);
    expect(removeNode(placed, 'shelf')).toEqual(starter);
  });
});

describe('routeFor', () => {
  it('reads end at the cache when present, otherwise at the database', () => {
    expect(routeFor(layoutGraph(starter), 'read').map((n) => n.id)).toEqual(['client', 'gate', 'kitchen', 'store']);
    const placed = layoutGraph(placeInSlot(starter, findSlot(starter, 'cache')!, shelf));
    expect(routeFor(placed, 'read').map((n) => n.id)).toEqual(['client', 'gate', 'kitchen', 'shelf']);
    expect(routeFor(placed, 'write').map((n) => n.id)).toEqual(['client', 'gate', 'kitchen', 'store']);
  });
});
