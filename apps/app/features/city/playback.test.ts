import { buildGraph, buildScenario, simulate } from '@stackopolis/sim-engine';
import { describe, expect, it } from 'vitest';
import { IDLE_FRAME, MAX_PIPS, PLAYBACK_SPEEDUP, pipCountFor, sampleFrame, speedFor, waitShare } from './playback';

const graph = buildGraph({
  nodes: [
    { id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' },
    { id: 'kitchen', kind: 'server', plainName: 'Kitchen', realName: 'App server' },
    { id: 'store', kind: 'database', plainName: 'Storeroom', realName: 'Database' },
    { id: 'shelf', kind: 'cache', plainName: 'Ready shelf', realName: 'Cache' },
  ],
  edges: [
    { from: 'client', to: 'kitchen' },
    { from: 'kitchen', to: 'shelf' },
    { from: 'shelf', to: 'store' },
  ],
});
const result = simulate(
  graph,
  buildScenario({ readRps: 450, writeRps: 30, curve: 'spike', durationSec: 24, spike: { atSec: 10, durationSec: 8, multiplier: 1.6 } }),
  { seed: 1 },
);

describe('sampleFrame', () => {
  it('Pip count and speed rise with the spike', () => {
    const calm = sampleFrame(result, 5);
    const spike = sampleFrame(result, 12);
    expect(spike.rps).toBeGreaterThan(calm.rps);
    expect(spike.pipCount).toBeGreaterThan(calm.pipCount);
    expect(spike.speed).toBeGreaterThan(calm.speed);
  });

  it('cache hit ratio grows as it warms up', () => {
    const early = sampleFrame(result, 0).nodes.shelf!.hitRatio!;
    const late = sampleFrame(result, 20).nodes.shelf!.hitRatio!;
    expect(late).toBeGreaterThan(early);
  });

  it('clamps time and reports done at the end', () => {
    expect(sampleFrame(result, -3).progress).toBe(0);
    const end = sampleFrame(result, 999);
    expect(end.done).toBe(true);
    expect(end.progress).toBe(1);
  });

  it('flags overloaded nodes only above 0.9 utilization', () => {
    const f = sampleFrame(result, 12);
    for (const n of Object.values(f.nodes)) expect(n.overloaded).toBe(n.utilization > 0.9);
  });
});

describe('helpers', () => {
  it('waitShare is 0 up to 0.9, then grows and caps', () => {
    expect(waitShare(0.9)).toBe(0);
    expect(waitShare(1)).toBeGreaterThan(0);
    expect(waitShare(5)).toBe(0.9);
  });
  it('pip count is bounded', () => {
    expect(pipCountFor(0)).toBe(8);
    expect(pipCountFor(1e6)).toBe(MAX_PIPS);
    expect(IDLE_FRAME.pipCount).toBeLessThanOrEqual(MAX_PIPS);
  });
  it('speed scales with load', () => {
    expect(speedFor(100, 800)).toBeLessThan(speedFor(800, 800));
    expect(PLAYBACK_SPEEDUP).toBeGreaterThan(0);
  });
});

describe('sampleFrame at the end of a run', () => {
  it('shows the run totals, not the last instant', async () => {
    const { simulate } = await import('@stackopolis/sim-engine');
    const graph = {
      nodes: [
        { id: 'c', kind: 'client', plainName: 'Customers', realName: 'Clients', capacityRps: 1e9, baseLatencyMs: 0 },
        { id: 's', kind: 'server', plainName: 'Kitchen', realName: 'App server', capacityRps: 100, baseLatencyMs: 20 },
      ],
      edges: [{ from: 'c', to: 's' }],
    } as const;
    const r = simulate(graph as never, {
      durationSec: 10, tickMs: 100,
      traffic: { readRps: 60, writeRps: 0, curve: 'spike', spike: { atSec: 2, durationSec: 3, multiplier: 3 } },
      events: [],
    } as never, { seed: 1 });
    const end = sampleFrame(r, r.durationSec);
    expect(end.errorRate).toBe(r.summary.errorRate);
    expect(end.p99).toBe(r.summary.p99Ms);
    expect(end.errorRate).toBeGreaterThan(0);
  });
});
