import { describe, expect, it } from 'vitest';
import { simulate } from '../src';
import { build, scenario } from './helpers';

const last = <T>(a: T[]) => a[a.length - 1]!;

describe('golden scenarios', () => {
  it('1. one server at 50% load: no errors, low p99', () => {
    const r = simulate(build(1), scenario(450, 50), { seed: 1 });
    expect(r.summary.errorRate).toBeLessThan(0.001);
    expect(r.summary.p99Ms).toBeLessThan(200);
    expect(last(r.ticks).nodes.s1!.utilization).toBeCloseTo(0.5, 2);
  });

  it('2. one server at 2x capacity: error rate above 40%', () => {
    const r = simulate(build(1, { dbCap: 1e6 }), scenario(1800, 200), { seed: 1 });
    expect(r.summary.errorRate).toBeGreaterThan(0.4);
  });

  it('3. a second server behind the LB halves per-server utilization', () => {
    const one = simulate(build(1), scenario(600), { seed: 1 });
    const two = simulate(build(2), scenario(600), { seed: 1 });
    const u1 = last(one.ticks).nodes.s1!.utilization;
    const u2 = last(two.ticks).nodes.s1!.utilization;
    expect(u2).toBeCloseTo(u1 / 2, 3);
  });

  it('4. a 0.9 hit cache cuts DB read load 6x-14x after warm-up', () => {
    const base = simulate(build(2, { dbCap: 1e6 }), scenario(900), { seed: 1 });
    const cached = simulate(build(2, { cache: true, dbCap: 1e6 }), scenario(900), { seed: 1 });
    const ratio = last(base.ticks).nodes.db!.arrivalRps / last(cached.ticks).nodes.db!.arrivalRps;
    expect(ratio).toBeGreaterThan(6);
    expect(ratio).toBeLessThan(14);
  });

  it('5. cache hit ratio is lower early than late', () => {
    const r = simulate(build(1, { cache: true }), scenario(400), { seed: 1 });
    expect(r.ticks[5]!.nodes.cache!.hitRatio!).toBeLessThan(last(r.ticks).nodes.cache!.hitRatio!);
    expect(r.ticks[0]!.nodes.cache!.hitRatio).toBe(0);
  });

  it('6. writes bypass the cache', () => {
    const r = simulate(build(1, { cache: true }), scenario(0, 300), { seed: 1 });
    expect(last(r.ticks).nodes.cache!.arrivalRps).toBe(0);
    expect(last(r.ticks).nodes.db!.arrivalRps).toBeCloseTo(300, 3);
  });

  it('7. crashing one of two servers doubles the survivor load', () => {
    const r = simulate(
      build(2),
      scenario(600, 0, { events: [{ atSec: 30, type: 'crash', target: 's2' }] }),
      { seed: 1 },
    );
    const before = r.ticks[100]!.nodes.s1!.utilization;
    const after = last(r.ticks).nodes.s1!.utilization;
    expect(after).toBeCloseTo(before * 2, 3);
    expect(last(r.ticks).nodes.s2!.arrivalRps).toBe(0);
  });

  it('8. a spike raises p99 during vs before', () => {
    const r = simulate(
      build(1),
      scenario(500, 0, {
        traffic: { readRps: 500, writeRps: 0, curve: 'spike', spike: { atSec: 30, durationSec: 10, multiplier: 1.8 } },
      }),
      { seed: 1 },
    );
    expect(r.ticks[350]!.global.p99).toBeGreaterThan(r.ticks[200]!.global.p99);
  });

  it('9. same seed deep-equals; different seed changes pips, not aggregates', () => {
    const g = build(2, { cache: true });
    const s = scenario(700, 70);
    const a = simulate(g, s, { seed: 7 });
    const b = simulate(g, s, { seed: 7 });
    const c = simulate(g, s, { seed: 8 });
    expect(a).toEqual(b);
    expect(a.pips).not.toEqual(c.pips);
    expect(Math.abs(c.summary.p99Ms - a.summary.p99Ms)).toBeLessThanOrEqual(a.summary.p99Ms * 0.05);
    expect(Math.abs(c.summary.errorRate - a.summary.errorRate)).toBeLessThanOrEqual(0.05);
  });

  it('10. more capacity never increases error rate', () => {
    let prev = Infinity;
    for (const cap of [300, 500, 800, 1000, 1500, 2500, 5000]) {
      const e = simulate(build(1, { serverCap: cap, dbCap: cap }), scenario(1200, 100), { seed: 1 }).summary.errorRate;
      expect(e).toBeLessThanOrEqual(prev + 1e-12);
      prev = e;
    }
  });

  it('keeps p50 <= p95 <= p99 on every tick', () => {
    const r = simulate(build(1, { cache: true }), scenario(1500, 200), { seed: 1 });
    for (const t of r.ticks) {
      expect(t.global.p50).toBeLessThanOrEqual(t.global.p95);
      expect(t.global.p95).toBeLessThanOrEqual(t.global.p99);
    }
  });

  it('traces pips hop by hop', () => {
    const r = simulate(build(2, { cache: true }), scenario(500, 50), { seed: 3 });
    expect(r.pips.length).toBeGreaterThan(0);
    for (const p of r.pips) {
      expect(p.hops[0]!.nodeId).toBe('client');
      expect(p.totalMs).toBeCloseTo(p.hops.reduce((s, h) => s + h.latencyMs, 0), 6);
    }
  });
});
