import * as engine from '@stackopolis/sim-engine';
import { NODE_KIND_IDS } from '@stackopolis/sim-engine';
import type { BlueprintSummary } from '@stackopolis/api-client';
import { describe, expect, it } from 'vitest';
import {
  SANDBOX_PALETTE,
  SANDBOX_STARTER,
  SCENARIOS,
  crashTarget,
  defaultTitle,
  designCard,
  designStats,
  graphToSpec,
  levelSave,
  runSandbox,
  sandboxSave,
  scenarioFor,
  shareLink,
  sharedSummary,
  spreadZones,
  starterFor,
  withCrowd,
  type ScenarioId,
} from './sandbox';

const spec = (extra: { id: string; kind: string }[], edges: [string, string][]) => ({
  nodes: [
    ...SANDBOX_STARTER.nodes,
    ...extra.map((n) => ({ id: n.id, kind: n.kind as never, plainName: n.id, realName: n.kind })),
  ],
  edges: edges.map(([from, to]) => ({ from, to })),
});

const small = spec(
  [
    { id: 'kitchen', kind: 'server' },
    { id: 'storeroom', kind: 'database' },
  ],
  [
    ['client', 'kitchen'],
    ['kitchen', 'storeroom'],
  ],
);

const twoKitchens = spec(
  [
    { id: 'gate', kind: 'loadBalancer' },
    { id: 'k1', kind: 'server' },
    { id: 'k2', kind: 'server' },
    { id: 'db1', kind: 'database' },
    { id: 'db2', kind: 'database' },
  ],
  [
    ['client', 'gate'],
    ['gate', 'k1'],
    ['gate', 'k2'],
    ['k1', 'db1'],
    ['k2', 'db2'],
  ],
);

describe('sandbox palette', () => {
  it('offers every building kind in the engine registry except the crowd', () => {
    expect([...SANDBOX_PALETTE].sort()).toEqual([...NODE_KIND_IDS].filter((k) => k !== 'client').sort());
  });
  it('has the four scenarios of the brief', () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual(['steady', 'spike', 'crash', 'zone']);
  });
});

describe('scenarios', () => {
  const graph = engine.buildGraph(small);
  it('steady and spike differ only in the traffic curve', () => {
    expect(scenarioFor('steady', graph).traffic.curve).toBe('steady');
    expect(scenarioFor('spike', graph).traffic).toMatchObject({ curve: 'spike', spike: { multiplier: 3 } });
    expect(scenarioFor('steady', graph).events).toEqual([]);
  });
  it('crash hits the first kitchen and then recovers', () => {
    expect(crashTarget(graph)).toBe('kitchen');
    expect(scenarioFor('crash', graph).events.map((e) => [e.type, e.target])).toEqual([
      ['crash', 'kitchen'],
      ['recover', 'kitchen'],
    ]);
  });
  it('crash without any building to hit is just a quiet day, not an error', () => {
    expect(scenarioFor('crash', engine.buildGraph(SANDBOX_STARTER)).events).toEqual([]);
  });
  it('zone outage takes zone a down', () => {
    expect(scenarioFor('zone', graph).events).toEqual([expect.objectContaining({ type: 'zoneOutage', zone: 'a' })]);
  });
});

describe('spreadZones', () => {
  it('alternates zones per kind and leaves the crowd and gates alone', () => {
    const g = spreadZones(engine.buildGraph(twoKitchens));
    const zone = (id: string) => (g.nodes.find((n) => n.id === id) as { zone?: string }).zone;
    expect([zone('k1'), zone('k2'), zone('db1'), zone('db2')]).toEqual(['a', 'b', 'a', 'b']);
    expect(zone('client')).toBeUndefined();
    expect(zone('gate')).toBeUndefined();
  });
  it('keeps a zone that is already set', () => {
    const g = engine.buildGraph({ ...small, nodes: small.nodes.map((n) => (n.id === 'kitchen' ? { ...n, zone: 'z' } : n)) });
    expect((spreadZones(g).nodes.find((n) => n.id === 'kitchen') as { zone?: string }).zone).toBe('z');
  });
});

describe('running a design', () => {
  const ids: ScenarioId[] = ['steady', 'spike', 'crash', 'zone'];
  it.each(ids)('runs %s to a scored result', (id) => {
    const run = runSandbox(engine, twoKitchens, id);
    expect(run.evaluation.stars).toBeGreaterThanOrEqual(0);
    expect(run.result.summary.costPerMonth).toBeGreaterThan(0);
    expect(run.lines.length).toBeGreaterThan(0);
  });
  it('is deterministic', () => {
    expect(runSandbox(engine, small, 'spike').result.summary).toEqual(runSandbox(engine, small, 'spike').result.summary);
  });
  it('a zone outage hurts a single kitchen more than two spread over both zones', () => {
    const one = runSandbox(engine, small, 'zone').result.summary.errorRate;
    const two = runSandbox(engine, twoKitchens, 'zone').result.summary.errorRate;
    expect(one).toBeGreaterThan(two);
  });
});

describe('saving', () => {
  const run = runSandbox(engine, small, 'steady');
  it('a sandbox save has no level and carries the measured numbers', () => {
    const req = sandboxSave('  My town  ', run);
    expect(req).toMatchObject({ title: 'My town', origin: 'sandbox', simSummary: { stars: run.evaluation.stars, costPerMonth: run.result.summary.costPerMonth } });
    expect(req.levelId).toBeUndefined();
    expect(req.graph.nodes).toHaveLength(run.graph.nodes.length);
  });
  it('a level save names its level', () => {
    expect(levelSave('Ready shelf', 'w1.ready-shelf', run)).toMatchObject({ origin: 'level', levelId: 'w1.ready-shelf' });
  });
  it('default titles say which test was used', () => {
    expect(defaultTitle('zone', 2)).toBe('Sandbox design 3 (zone outage)');
  });
});

describe('opening a stored design', () => {
  it('round-trips a design through the canvas shape', () => {
    const graph = engine.buildGraph(twoKitchens);
    const back = engine.buildGraph(graphToSpec(graph as never));
    expect(back).toEqual(graph);
  });
  it('keeps cache settings', () => {
    const withCache = spec([{ id: 'shelf', kind: 'cache' }], [['client', 'shelf']]);
    const g = engine.buildGraph({ ...withCache, nodes: withCache.nodes.map((n) => (n.id === 'shelf' ? { ...n, config: { hitRatioTarget: 0.5 } } : n)) });
    expect(engine.buildGraph(graphToSpec(g as never))).toEqual(g);
  });
  it('drops nodes of unknown kinds and roads to nothing, instead of trusting them', () => {
    const s = graphToSpec({
      nodes: [{ id: 'a', kind: 'client' }, { id: 'b', kind: 'teleporter' }, 'junk', { kind: 'server' }],
      edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'zzz' }, null],
    });
    expect(s.nodes.map((n) => n.id)).toEqual(['a']);
    expect(s.edges).toEqual([]);
  });
  it('starts from the design\'s own crowd, or adds one', () => {
    expect(starterFor(twoKitchens).nodes).toHaveLength(1);
    const noCrowd = { nodes: [twoKitchens.nodes[2]!], edges: [] };
    expect(starterFor(noCrowd)).toBe(SANDBOX_STARTER);
    expect(withCrowd(noCrowd).nodes.map((n) => n.kind)).toEqual(['client', 'server']);
  });
});

describe('gallery cards', () => {
  const base: BlueprintSummary = {
    id: 'b1', title: 'Lunch fix', origin: 'sandbox', levelId: null, simSummary: { stars: 2, costPerMonth: 4210.4, p99Ms: 120.2 },
    shared: false, shareToken: null, remixedFrom: null, hidden: false, createdAt: '2026-01-01T00:00:00Z',
  };
  it('says where a design came from and who can see it', () => {
    expect(designCard(base)).toMatchObject({ origin: 'Sandbox design', shared: false, status: 'Private. Only you can see it.', stats: '2 of 3 stars, 4210 per month, slowest orders 120 ms' });
    expect(designCard({ ...base, origin: 'level', levelId: 'w1.x', shared: true, shareToken: 't' }, () => 'Ready shelf')).toMatchObject({ origin: 'Built in the level: Ready shelf', status: expect.stringContaining('Shared') });
    expect(designCard({ ...base, hidden: true }).status).toMatch(/moderator/);
    expect(designCard({ ...base, remixedFrom: 'Ada' }).remixedFrom).toBe('Ada');
  });
  it('has no stats line without a summary', () => {
    expect(designStats(null)).toBeNull();
    expect(designStats({})).toBeNull();
  });
  it('builds the link from the path', () => {
    expect(shareLink('/shared/abc', 'https://x.test/')).toBe('https://x.test/shared/abc');
    expect(shareLink('shared/abc', 'https://x.test')).toBe('https://x.test/shared/abc');
  });
  it('summarises a shared design with its author', () => {
    const s = sharedSummary({ title: 'T', origin: 'sandbox', levelId: null, graph: { nodes: [{ kind: 'client' }, { kind: 'server' }], edges: [{ from: 'a', to: 'b' }] }, simSummary: null, authorName: 'Ada', remixedFrom: 'Bo', sharedAt: '' });
    expect(s).toMatchObject({ byline: 'By Ada, remixed from Bo', counts: '2 buildings and 1 road', stats: null });
  });
});
