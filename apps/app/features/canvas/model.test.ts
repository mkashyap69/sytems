import type { GraphSpec } from '@stackopolis/sim-engine';
import { describe, expect, it } from 'vitest';
import { KIND_REGISTRY, canRoad, kindDef } from './kinds';
import { MAX_PER_KIND, addNode, canRedo, canUndo, connect, createCanvas, disconnect, graphOf, redo, removeNode, reset, undo, whyNotConnect, type CanvasState, type EditResult } from './model';

const starter: GraphSpec = {
  nodes: [
    { id: 'customers', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    { id: 'store', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
  ],
  edges: [{ from: 'customers', to: 'kitchen' }],
};
const fresh = () => createCanvas(starter, ['server', 'cache', 'database']);
const ok = (r: EditResult): CanvasState => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe('adding', () => {
  it('names new buildings Kitchen 2, Kitchen 3 with unique ids', () => {
    let s = fresh();
    const a = addNode(s, 'server');
    s = ok(a);
    expect(a.ok && a.id).toBe('kitchen-2');
    expect(s.addedNodes[0]).toMatchObject({ plainName: 'Kitchen 2', realName: 'App server', kind: 'server' });
    s = ok(addNode(s, 'server'));
    expect(s.addedNodes.map((n) => n.plainName)).toEqual(['Kitchen 2', 'Kitchen 3']);
    expect(new Set(graphOf(s).nodes.map((n) => n.id)).size).toBe(graphOf(s).nodes.length);
  });

  it('the first building of a kind has no number', () => {
    const r = addNode(fresh(), 'cache');
    expect(r.ok && r.state.addedNodes[0]!.plainName).toBe('Ready shelf');
  });

  it('refuses kinds outside the palette and too many of one kind', () => {
    const r = addNode(fresh(), 'loadBalancer');
    expect(r).toMatchObject({ ok: false });
    let s = fresh();
    for (let i = 1; i < MAX_PER_KIND; i++) s = ok(addNode(s, 'server'));
    expect(addNode(s, 'server')).toMatchObject({ ok: false });
  });

  it('an unknown kind in the palette still works as a generic block', () => {
    const s = createCanvas(starter, ['hologram']);
    const r = addNode(s, 'hologram');
    expect(r.ok && r.state.addedNodes[0]).toMatchObject({ kind: 'hologram', plainName: 'hologram' });
    expect(kindDef('hologram').model).toBe('generic');
    expect(kindDef('queue')).toMatchObject({ model: 'generic', plain: 'Ticket Rail' }); // engine kind, no block model yet
  });
});

describe('connecting and the routing tiers', () => {
  it('allows lower tier to higher tier only', () => {
    let s = ok(addNode(fresh(), 'cache'));
    expect(connect(s, 'kitchen', 'shelf')).toMatchObject({ ok: true });
    expect(connect(s, 'shelf', 'kitchen')).toMatchObject({ ok: false });
    expect(connect(s, 'kitchen', 'kitchen')).toMatchObject({ ok: false });
    s = ok(addNode(s, 'server'));
    const sideways = connect(s, 'kitchen', 'kitchen-2');
    expect(sideways.ok).toBe(false);
    expect(!sideways.ok && sideways.reason).toMatch(/sideways/);
    expect(connect(s, 'store', 'customers')).toMatchObject({ ok: false });
    expect(canRoad('client', 'server')).toBe(true);
    expect(canRoad('client', 'database')).toBe(false); // skips the kitchen: the engine would ignore it
    expect(connect(s, 'customers', 'store')).toMatchObject({ ok: false });
    expect(canRoad('database', 'client')).toBe(false);
  });

  it('rejects duplicates, including starter roads, and unknown buildings', () => {
    const s = ok(addNode(fresh(), 'cache'));
    expect(whyNotConnect(s, 'customers', 'kitchen')).toMatch(/already/);
    const c = ok(connect(s, 'kitchen', 'shelf'));
    expect(whyNotConnect(c, 'kitchen', 'shelf')).toMatch(/already/);
    expect(whyNotConnect(c, 'kitchen', 'ghost')).toBeTruthy();
  });

  it('every registered tier matches the engine order', () => {
    const tiers = ['client', 'loadBalancer', 'server', 'cache', 'database'].map((k) => KIND_REGISTRY[k]!.tier);
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    expect(new Set(tiers).size).toBe(5);
  });

  it('can connect two starter buildings (the level only needs a road)', () => {
    const s = ok(connect(fresh(), 'kitchen', 'store'));
    expect(graphOf(s).edges).toContainEqual({ from: 'kitchen', to: 'store' });
    expect(s.starter).toBe(starter);
  });
});

describe('locked starter', () => {
  it('starter buildings and roads cannot be removed', () => {
    const s = fresh();
    expect(removeNode(s, 'kitchen')).toMatchObject({ ok: false });
    expect(disconnect(s, 'customers', 'kitchen')).toMatchObject({ ok: false });
    expect(graphOf(s)).toEqual(starter);
  });

  it('removing a built building also cuts its roads; disconnect only touches built roads', () => {
    let s = ok(addNode(fresh(), 'cache'));
    s = ok(connect(s, 'kitchen', 'shelf'));
    s = ok(connect(s, 'shelf', 'store'));
    expect(ok(disconnect(s, 'shelf', 'store')).addedEdges).toHaveLength(1);
    expect(disconnect(s, 'kitchen', 'store')).toMatchObject({ ok: false });
    const gone = ok(removeNode(s, 'shelf'));
    expect(gone.addedNodes).toHaveLength(0);
    expect(gone.addedEdges).toHaveLength(0);
    expect(graphOf(gone)).toEqual(starter);
  });
});

describe('undo and redo', () => {
  it('walks back and forward through every kind of edit', () => {
    let s = fresh();
    const snaps = [graphOf(s)];
    s = ok(addNode(s, 'cache')); snaps.push(graphOf(s));
    s = ok(connect(s, 'kitchen', 'shelf')); snaps.push(graphOf(s));
    s = ok(connect(s, 'shelf', 'store')); snaps.push(graphOf(s));
    s = ok(disconnect(s, 'shelf', 'store')); snaps.push(graphOf(s));
    s = ok(connect(s, 'shelf', 'store')); snaps.push(graphOf(s));
    s = ok(removeNode(s, 'shelf')); snaps.push(graphOf(s));
    for (let i = snaps.length - 1; i > 0; i--) {
      expect(graphOf(s)).toEqual(snaps[i]);
      s = undo(s);
    }
    expect(graphOf(s)).toEqual(snaps[0]);
    expect(canUndo(s)).toBe(false);
    expect(canRedo(s)).toBe(true);
    for (let i = 1; i < snaps.length; i++) {
      s = redo(s);
      expect(graphOf(s)).toEqual(snaps[i]);
    }
    expect(canRedo(s)).toBe(false);
  });

  it('a new edit clears the redo stack; undo with nothing to undo is a no-op', () => {
    const s0 = fresh();
    expect(undo(s0)).toBe(s0);
    expect(redo(s0)).toBe(s0);
    let s = ok(addNode(s0, 'server'));
    s = undo(s);
    expect(canRedo(s)).toBe(true);
    s = ok(addNode(s, 'cache'));
    expect(canRedo(s)).toBe(false);
  });

  it('reset returns to the starter', () => {
    const s = reset(ok(addNode(fresh(), 'server')));
    expect(graphOf(s)).toEqual(starter);
    expect(canUndo(s)).toBe(false);
  });
});
