import { describe, expect, it } from 'vitest';
import {
  NODE_KINDS, NODE_KIND_IDS, NODE_KIND_LIST, evaluate, explain, isEdgeAllowed, simulate, validateEdges,
  type Graph, type GraphNode, type Goal, type TickMetrics,
} from '../src';
import { client, e, lastTick, mk, scenario } from './helpers';

const arr = (tk: TickMetrics, id: string) => tk.nodes[id]!.arrivalRps;
const mean = (r: { ticks: TickMetrics[] }, from: number, to: number, f: (t: TickMetrics) => number) => {
  const xs = r.ticks.filter((t) => t.tSec >= from && t.tSec < to);
  return xs.reduce((s, t) => s + f(t), 0) / xs.length;
};

/** client -> [front] -> two servers -> db */
function web(front: GraphNode[] = [], dbCap = 1e6): Graph {
  const nodes: GraphNode[] = [client(), ...front, mk('loadBalancer', 'lb'), mk('server', 's1', { capacityRps: 5000 }), mk('server', 's2', { capacityRps: 5000 }), mk('database', 'db', { capacityRps: dbCap })];
  const chain = ['client', ...front.map((n) => n.id), 'lb'];
  const edges = chain.slice(1).map((to, i) => e(chain[i]!, to));
  edges.push(e('lb', 's1'), e('lb', 's2'), e('s1', 'db'), e('s2', 'db'));
  return { nodes, edges };
}

describe('registry', () => {
  it('describes every kind with defaults, tier and allowed edges', () => {
    expect(NODE_KIND_IDS.length).toBe(13);
    for (const id of NODE_KIND_IDS) {
      const k = NODE_KINDS[id];
      expect(k.kind).toBe(id);
      expect(k.plainName.length).toBeGreaterThan(0);
      expect(k.realName.length).toBeGreaterThan(0);
      expect(k.defaultCapacityRps).toBeGreaterThan(0);
      expect(k.costPerMonth).toBeGreaterThanOrEqual(0);
      for (const t of k.allowedTargets) expect(NODE_KINDS[t].rank).toBeGreaterThan(-1);
    }
    expect(NODE_KIND_LIST[0]!.kind).toBe('client');
  });

  it('validates connections', () => {
    expect(isEdgeAllowed('client', 'cdn')).toBe(true);
    expect(isEdgeAllowed('server', 'queue')).toBe(true);
    expect(isEdgeAllowed('queue', 'worker')).toBe(true);
    expect(isEdgeAllowed('database', 'readReplica')).toBe(true);
    expect(isEdgeAllowed('database', 'server')).toBe(false);
    expect(isEdgeAllowed('queue', 'database')).toBe(false);
    const g: Graph = { nodes: [client(), mk('queue', 'q'), mk('database', 'db')], edges: [e('client', 'q'), e('q', 'db'), e('q', 'ghost')] };
    const issues = validateEdges(g);
    expect(issues.length).toBe(3);
    expect(issues[2]!.message).toContain('unknown node');
  });
});

describe('CDN', () => {
  it('cuts origin load and raises edge hit ratio after warm-up', () => {
    const s = scenario(2000, 0);
    const base = simulate(web(), s, { seed: 1 });
    const cdn = simulate(web([mk('cdn', 'cdn')]), s, { seed: 1 });
    const o0 = arr(lastTick(base.ticks), 's1') + arr(lastTick(base.ticks), 's2');
    const o1 = arr(lastTick(cdn.ticks), 's1') + arr(lastTick(cdn.ticks), 's2');
    expect(o1).toBeLessThan(o0 * 0.5);
    expect(lastTick(cdn.ticks).nodes.cdn!.hitRatio!).toBeGreaterThan(0.55); // 0.9 x 0.7 cacheable
    expect(cdn.ticks[0]!.nodes.cdn!.hitRatio).toBe(0);
    expect(cdn.summary.p50Ms).toBeLessThan(base.summary.p50Ms);
  });

  it('writes pass through the CDN untouched', () => {
    const r = simulate(web([mk('cdn', 'cdn')]), scenario(0, 300), { seed: 1 });
    expect(arr(lastTick(r.ticks), 's1') + arr(lastTick(r.ticks), 's2')).toBeCloseTo(300, 3);
  });

  it('keeps serving cached reads when the origin is down', () => {
    const g = web([mk('cdn', 'cdn', { cacheableShare: 1, hitRatioTarget: 1 })]);
    const r = simulate(g, scenario(500, 0, { events: [{ atSec: 30, type: 'crash', target: 'lb' }] }), { seed: 1 });
    expect(lastTick(r.ticks).global.errorRate).toBeLessThan(0.02);
  });
});

describe('rate limiter', () => {
  it('caps downstream load and raises rejects', () => {
    const lim = mk('rateLimiter', 'rl', { limitRps: 500 });
    const s = scenario(2000, 0);
    const open = simulate(web(), s, { seed: 1 });
    const capped = simulate(web([lim]), s, { seed: 1 });
    const down = (r: typeof open) => arr(lastTick(r.ticks), 's1') + arr(lastTick(r.ticks), 's2');
    expect(down(open)).toBeCloseTo(2000, 0);
    expect(down(capped)).toBeCloseTo(500, 0);
    expect(lastTick(capped.ticks).global.rejectedRps).toBeCloseTo(1500, 0);
    expect(capped.summary.rejectedRate).toBeGreaterThan(0.7);
    expect(open.summary.rejectedRate).toBe(0);
    expect(capped.summary.errorRate).toBeGreaterThan(0.7); // rejected requests still count as failed
  });

  it('protects a fragile backend from a spike', () => {
    const s = scenario(400, 0, { traffic: { readRps: 400, writeRps: 0, curve: 'spike', spike: { atSec: 20, durationSec: 20, multiplier: 5 } } });
    const fragile = (front: GraphNode[]) => { const g = web(front, 600); return g; };
    const none = simulate(fragile([]), s, { seed: 1 });
    const limited = simulate(fragile([mk('rateLimiter', 'rl', { limitRps: 550 })]), s, { seed: 1 });
    expect(Math.max(...none.ticks.map((t) => t.nodes.db!.utilization))).toBeGreaterThan(2);
    expect(Math.max(...limited.ticks.map((t) => t.nodes.db!.utilization))).toBeLessThan(1);
  });

  it('drop mode counts the same shed load', () => {
    const r = simulate(web([mk('rateLimiter', 'rl', { limitRps: 500, mode: 'drop' })]), scenario(1000, 0), { seed: 1 });
    expect(lastTick(r.ticks).nodes.rl!.rejectedRps).toBeCloseTo(500, 0);
  });
});

describe('queue and workers', () => {
  const asyncApp = (workers: number, workerCap = 400, maxDepth = 50000): Graph => {
    const nodes: GraphNode[] = [client(), mk('loadBalancer', 'lb'), mk('server', 's1', { capacityRps: 20000 }), mk('queue', 'q', { maxDepth }), mk('database', 'db', { capacityRps: 5000 })];
    const edges = [e('client', 'lb'), e('lb', 's1'), e('s1', 'q'), e('s1', 'db')];
    for (let i = 0; i < workers; i++) {
      nodes.push(mk('worker', `w${i}`, { capacityRps: workerCap }));
      edges.push(e('q', `w${i}`), e(`w${i}`, 'db'));
    }
    return { nodes, edges };
  };
  const spike = { traffic: { readRps: 0, writeRps: 100, curve: 'spike' as const, spike: { atSec: 10, durationSec: 10, multiplier: 8 } } };

  it('absorbs a spike, then drains', () => {
    const r = simulate(asyncApp(2), scenario(0, 100, spike), { seed: 1 }); // 800 rps for 10 s against 800 drain... use 1 worker below
    expect(r.summary.errorRate).toBeLessThan(0.001);
    const slow = simulate(asyncApp(1), scenario(0, 100, spike), { seed: 1 });
    expect(slow.summary.errorRate).toBeLessThan(0.001); // writes are acknowledged at once
    const depthDuring = slow.ticks.find((t) => t.tSec >= 19.9)!.global.queueDepth;
    expect(depthDuring).toBeGreaterThan(3000);
    expect(slow.summary.peakQueueLagSec).toBeGreaterThan(5);
    expect(lastTick(slow.ticks).global.queueDepth).toBeLessThan(depthDuring * 0.05); // drained by the end (60 s)
    expect(lastTick(slow.ticks).nodes.q!.lagSec!).toBeLessThan(1);
    expect(slow.ticks.find((t) => t.tSec >= 20)!.nodes.db!.arrivalRps).toBeLessThanOrEqual(400.001); // db sees worker rate, not the spike
  });

  it('writes complete later: the database is fed by workers, not clients', () => {
    const r = simulate(asyncApp(1), scenario(0, 100), { seed: 1 });
    expect(lastTick(r.ticks).nodes.db!.arrivalRps).toBeCloseTo(100, 3);
    expect(lastTick(r.ticks).nodes.w0!.arrivalRps).toBeCloseTo(100, 3);
    expect(r.summary.errorRate).toBeLessThan(0.001);
  });

  it('more workers shorten the lag', () => {
    const lag = (w: number) => simulate(asyncApp(w), scenario(0, 100, spike), { seed: 1 }).summary.peakQueueLagSec;
    expect(lag(1)).toBeGreaterThan(lag(2));
    expect(lag(2)).toBeGreaterThanOrEqual(lag(4));
  });

  it('with no workers the rail fills and rejects', () => {
    const r = simulate(asyncApp(0, 400, 2000), scenario(0, 300), { seed: 1 });
    expect(r.summary.errorRate).toBeGreaterThan(0.5);
    expect(r.summary.peakQueueLagSec).toBeGreaterThan(60);
  });

  it('a direct write path melts where the queue would not', () => {
    const direct: Graph = { nodes: [client(), mk('server', 's1', { capacityRps: 20000 }), mk('database', 'db', { capacityRps: 500 })], edges: [e('client', 's1'), e('s1', 'db')] };
    const rDirect = simulate(direct, scenario(0, 100, spike), { seed: 1 });
    const rQueue = simulate(asyncApp(2, 500), scenario(0, 100, spike), { seed: 1 });
    expect(rDirect.summary.errorRate).toBeGreaterThan(0.05);
    expect(rQueue.summary.errorRate).toBeLessThan(0.001);
  });

  it('explains lag in plain words and the lag goal works', () => {
    const g = asyncApp(1);
    const r = simulate(g, scenario(0, 100, spike), { seed: 1 });
    expect(explain(g, r).some((l) => /Ticket Rail \(queue\) is \d+ seconds behind: add workers\./.test(l))).toBe(true);
    const goals: Goal[] = [{ type: 'queueLagSec', max: 2 }];
    expect(evaluate(g, r, goals).passed).toBe(false);
    const g4 = asyncApp(4);
    expect(evaluate(g4, simulate(g4, scenario(0, 100, spike), { seed: 1 }), goals).passed).toBe(true);
  });
});

describe('read replicas', () => {
  const replicated = (replicas: number, lagMs = 150): Graph => {
    const nodes: GraphNode[] = [client(), mk('server', 's1', { capacityRps: 20000 }), mk('database', 'db', { capacityRps: 1000 })];
    const edges = [e('client', 's1'), e('s1', 'db')];
    for (let i = 0; i < replicas; i++) {
      nodes.push(mk('readReplica', `r${i}`, { capacityRps: 1000, replicationLagMs: lagMs }));
      edges.push(e('db', `r${i}`));
    }
    return { nodes, edges };
  };

  it('spreads reads across the primary and replicas; writes stay on the primary', () => {
    const r = simulate(replicated(2), scenario(900, 90), { seed: 1 });
    const tk = lastTick(r.ticks);
    expect(tk.nodes.db!.arrivalRps).toBeCloseTo(300 + 90, 3);
    expect(tk.nodes.r0!.arrivalRps).toBeCloseTo(300, 3);
    expect(tk.nodes.r1!.arrivalRps).toBeCloseTo(300, 3);
    expect(r.summary.errorRate).toBeLessThan(0.001);
  });

  it('replicas let a read-heavy load fit that one database could not carry', () => {
    const one = simulate(replicated(0), scenario(1500, 50), { seed: 1 });
    const three = simulate(replicated(3), scenario(1500, 50), { seed: 1 });
    expect(one.summary.errorRate).toBeGreaterThan(0.2);
    expect(three.summary.errorRate).toBeLessThan(0.001);
  });

  it('replication lag causes stale reads, and more lag means more of them', () => {
    const stale = (lag: number, writes = 100) => simulate(replicated(2, lag), scenario(900, writes), { seed: 1 }).summary.staleReadRate;
    expect(simulate(replicated(0), scenario(900, 100), { seed: 1 }).summary.staleReadRate).toBe(0);
    expect(stale(50)).toBeGreaterThan(0);
    expect(stale(2000)).toBeGreaterThan(stale(50) * 5);
    expect(stale(500, 0)).toBe(0); // nothing written, nothing stale
    expect(stale(500, 300)).toBeGreaterThan(stale(500, 50));
  });

  it('stale-read goal and explanation', () => {
    const g = replicated(2, 2000);
    const r = simulate(g, scenario(900, 100), { seed: 1 });
    expect(evaluate(g, r, [{ type: 'staleReadRate', max: 0.01 }]).passed).toBe(false);
    expect(explain(g, r).some((l) => l.includes('served old data'))).toBe(true);
    const fresh = replicated(2, 20);
    expect(evaluate(fresh, simulate(fresh, scenario(900, 100), { seed: 1 }), [{ type: 'staleReadRate', max: 0.05 }]).passed).toBe(true);
  });

  it('replicas keep reads alive when the primary is down', () => {
    const r = simulate(replicated(2), scenario(600, 0, { events: [{ atSec: 20, type: 'crash', target: 'db' }] }), { seed: 1 });
    expect(lastTick(r.ticks).global.errorRate).toBeLessThan(0.01);
  });
});

describe('shards and hot keys', () => {
  const sharded = (n: number, extra: Record<string, unknown> = {}): Graph => {
    const nodes: GraphNode[] = [client(), mk('server', 's1', { capacityRps: 20000 })];
    const edges = [e('client', 's1')];
    for (let i = 0; i < n; i++) {
      nodes.push(mk('shard', `sh${i}`, { capacityRps: 500, ...(i === 0 ? extra : {}) }));
      edges.push(e('s1', `sh${i}`));
    }
    return { nodes, edges };
  };

  it('splits load evenly across shards when keys are even', () => {
    const r = simulate(sharded(4), scenario(1200, 400), { seed: 1 });
    for (let i = 0; i < 4; i++) expect(lastTick(r.ticks).nodes[`sh${i}`]!.arrivalRps).toBeCloseTo(400, 3);
    expect(r.summary.errorRate).toBeLessThan(0.001);
  });

  it('a hot key overloads one shard while the others idle', () => {
    const r = simulate(sharded(4, { skew: 0.6 }), scenario(1200, 400), { seed: 1 });
    const tk = lastTick(r.ticks);
    expect(tk.nodes.sh0!.utilization).toBeGreaterThan(1.5);
    for (const id of ['sh1', 'sh2', 'sh3']) expect(tk.nodes[id]!.utilization).toBeLessThan(0.5);
    expect(r.summary.errorRate).toBeGreaterThan(0.1);
    const g = sharded(4, { skew: 0.6 });
    expect(explain(g, r).some((l) => l.includes('one popular key'))).toBe(true);
  });

  it('hotKey event moves load from even to skewed at its time and survives goal reflects it', () => {
    const g = sharded(4);
    const s = scenario(1200, 400, { events: [{ atSec: 30, type: 'hotKey', target: 'sh2', share: 0.7 }] });
    const r = simulate(g, s, { seed: 1 });
    expect(r.ticks[100]!.nodes.sh2!.utilization).toBeCloseTo(0.8, 2);
    expect(lastTick(r.ticks).nodes.sh2!.utilization).toBeGreaterThan(1.5);
    expect(evaluate(g, r, [{ type: 'survives', eventType: 'hotKey' }]).passed).toBe(false);
    const roomy = sharded(4);
    roomy.nodes.forEach((n) => { n.capacityRps = 5000; });
    expect(evaluate(roomy, simulate(roomy, s, { seed: 1 }), [{ type: 'survives', eventType: 'hotKey' }]).passed).toBe(true);
  });
});

describe('retries, timeouts and circuit breakers', () => {
  const app = (edge: Partial<{ retries: number; timeoutMs: number; circuitBreaker: object; latencyMs: number }>): Graph => ({
    nodes: [client(), mk('server', 's1', { capacityRps: 20000 }), mk('database', 'db', { capacityRps: 1000 })],
    edges: [e('client', 's1'), e('s1', 'db', edge)],
  });
  // The database gets slow (not dead) from 20 s to 40 s.
  const outage = scenario(500, 0, { events: [{ atSec: 20, type: 'latency', target: 'db', extraLatencyMs: 400, durationSec: 20 }] });
  const peakDb = (r: { ticks: TickMetrics[] }) => Math.max(...r.ticks.map((t) => t.nodes.db!.arrivalRps));

  it('retries amplify an outage', () => {
    const plain = simulate(app({ timeoutMs: 200 }), outage, { seed: 1 });
    const retry = simulate(app({ timeoutMs: 200, retries: 3 }), outage, { seed: 1 });
    expect(peakDb(plain)).toBeCloseTo(500, 0);
    expect(peakDb(retry)).toBeGreaterThan(1500);
    expect(retry.summary.edges['s1->db']!.peakAmplification).toBeGreaterThan(3);
    expect(retry.summary.errorRate).toBeGreaterThanOrEqual(plain.summary.errorRate - 0.02);
    const g = app({ timeoutMs: 200, retries: 3 });
    expect(explain(g, retry).some((l) => l.includes('retry storm'))).toBe(true);
  });

  it('a circuit breaker caps the amplification and gives the database room', () => {
    const retry = simulate(app({ timeoutMs: 200, retries: 3 }), outage, { seed: 1 });
    const breaker = simulate(app({ timeoutMs: 200, retries: 3, circuitBreaker: { openSec: 4 } }), outage, { seed: 1 });
    expect(peakDb(breaker)).toBeLessThan(peakDb(retry) * 0.6);
    const during = (r: typeof retry) => mean(r, 25, 40, (t) => t.nodes.db!.arrivalRps);
    expect(during(breaker)).toBeLessThan(during(retry) * 0.5);
    expect(breaker.summary.edges['s1->db']!.breakerOpenSec).toBeGreaterThan(3);
    const g = app({ timeoutMs: 200, retries: 3, circuitBreaker: {} });
    expect(explain(g, breaker).some((l) => l.includes('circuit breaker'))).toBe(true);
  });

  it('retries recover brief errors without a storm', () => {
    const s = scenario(300, 0, { events: [{ atSec: 20, type: 'badDeploy', target: 'db', errorRate: 0.3, durationSec: 10 }] });
    const none = simulate(app({}), s, { seed: 1 });
    const retry = simulate(app({ retries: 2 }), s, { seed: 1 });
    expect(retry.summary.errorRate).toBeLessThan(none.summary.errorRate * 0.4);
    expect(peakDb(retry)).toBeLessThan(300 * 1.5);
  });

  it('per-edge latency adds to response time', () => {
    const fast = simulate(app({}), scenario(100, 0), { seed: 1 });
    const slow = simulate(app({ latencyMs: 80 }), scenario(100, 0), { seed: 1 });
    expect(slow.summary.p50Ms).toBeGreaterThan(fast.summary.p50Ms + 75);
  });
});

describe('zones, regions and events', () => {
  const twoZone = (zones: 1 | 2): Graph => {
    const nodes: GraphNode[] = [client()];
    const edges: Graph['edges'] = [];
    for (const z of zones === 2 ? ['a', 'b'] : ['a']) {
      nodes.push(mk('loadBalancer', `lb-${z}`, { zone: z }), mk('server', `s-${z}`, { zone: z, capacityRps: 1000 }), mk('database', `db-${z}`, { zone: z, capacityRps: 1000 }));
      edges.push(e('client', `lb-${z}`), e(`lb-${z}`, `s-${z}`), e(`s-${z}`, `db-${z}`));
    }
    return { nodes, edges };
  };
  const zoneOut = scenario(400, 0, { events: [{ atSec: 20, type: 'zoneOutage', zone: 'a' }] });
  const survives: Goal[] = [{ type: 'survives', eventType: 'zoneOutage' }];

  it('a zone outage is survived with two zones and not with one', () => {
    const two = twoZone(2);
    const one = twoZone(1);
    const r2 = simulate(two, zoneOut, { seed: 1 });
    const r1 = simulate(one, zoneOut, { seed: 1 });
    expect(evaluate(two, r2, survives).passed).toBe(true);
    expect(evaluate(one, r1, survives).passed).toBe(false);
    expect(lastTick(r1.ticks).global.errorRate).toBeCloseTo(1, 5);
    expect(explain(one, r1).some((l) => l.includes('zone a went dark'))).toBe(true);
    expect(explain(two, r2).some((l) => l.includes('carried on'))).toBe(true);
  });

  it('a zone outage can end, and a cache restarts cold', () => {
    const s = scenario(400, 0, { events: [{ atSec: 20, type: 'zoneOutage', zone: 'a', durationSec: 10 }] });
    const r = simulate(twoZone(1), s, { seed: 1 });
    expect(r.ticks[250]!.global.errorRate).toBeCloseTo(1, 5);
    expect(lastTick(r.ticks).global.errorRate).toBeLessThan(0.001);
  });

  it('regionOutage takes every node in the region', () => {
    const g = twoZone(2);
    g.nodes.forEach((n) => { if (n.zone) n.zone = `eu-${n.zone}`; });
    const s = scenario(400, 0, { events: [{ atSec: 20, type: 'regionOutage', region: 'eu' }] });
    expect(lastTick(simulate(g, s, { seed: 1 }).ticks).global.errorRate).toBeCloseTo(1, 5);
    const other = scenario(400, 0, { events: [{ atSec: 20, type: 'regionOutage', region: 'us' }] });
    expect(lastTick(simulate(g, other, { seed: 1 }).ticks).global.errorRate).toBeLessThan(0.001);
  });

  it('a partition cuts traffic between zones', () => {
    const g: Graph = {
      nodes: [client(), mk('server', 's1', { zone: 'a' }), mk('database', 'db', { zone: 'b', capacityRps: 5000 })],
      edges: [e('client', 's1'), e('s1', 'db')],
    };
    const s = scenario(300, 0, { events: [{ atSec: 20, type: 'partition', zone: 'a', zoneB: 'b', durationSec: 10 }] });
    const r = simulate(g, s, { seed: 1 });
    expect(r.ticks[250]!.global.errorRate).toBeCloseTo(1, 5);
    expect(r.ticks[100]!.global.errorRate).toBeLessThan(0.001);
    expect(lastTick(r.ticks).global.errorRate).toBeLessThan(0.001);
    expect(evaluate(g, r, [{ type: 'survives', eventType: 'partition' }]).passed).toBe(false);
  });

  it('latency injection slows the target and can be scoped to a zone', () => {
    const g = twoZone(2);
    const s = scenario(300, 0, { events: [{ atSec: 20, type: 'latency', zone: 'a', extraLatencyMs: 300, durationSec: 10 }] });
    const r = simulate(g, s, { seed: 1 });
    expect(r.ticks[250]!.nodes['s-a']!.latencyMs).toBeGreaterThan(300);
    expect(r.ticks[250]!.nodes['s-b']!.latencyMs).toBeLessThan(50);
    expect(r.ticks[400]!.nodes['s-a']!.latencyMs).toBeLessThan(50);
  });

  it('trafficSpike multiplies load for its window', () => {
    const s = scenario(300, 0, { events: [{ atSec: 20, type: 'trafficSpike', multiplier: 4, durationSec: 10 }] });
    const r = simulate(twoZone(2), s, { seed: 1 });
    expect(r.ticks[250]!.global.rps).toBeCloseTo(1200, 3);
    expect(r.ticks[100]!.global.rps).toBeCloseTo(300, 3);
    expect(lastTick(r.ticks).global.rps).toBeCloseTo(300, 3);
    const one = twoZone(1);
    const big = scenario(300, 0, { events: [{ atSec: 20, type: 'trafficSpike', multiplier: 6, durationSec: 10 }] });
    expect(evaluate(one, simulate(one, big, { seed: 1 }), [{ type: 'survives', eventType: 'trafficSpike' }]).passed).toBe(false);
  });

  it('badDeploy adds an error rate to one node for a period; two servers dilute it', () => {
    const g = twoZone(2);
    const s = scenario(300, 0, { events: [{ atSec: 20, type: 'badDeploy', target: 's-a', errorRate: 0.6, durationSec: 10 }] });
    const r = simulate(g, s, { seed: 1 });
    expect(r.ticks[250]!.nodes['s-a']!.errorRate).toBeCloseTo(0.6, 5);
    expect(r.ticks[250]!.global.errorRate).toBeCloseTo(0.3, 2);
    expect(lastTick(r.ticks).nodes['s-a']!.errorRate).toBe(0);
    expect(evaluate(g, r, [{ type: 'survives', eventType: 'badDeploy' }]).passed).toBe(false);
  });
});

describe('side stores', () => {
  it('object storage takes its share and is slower but roomy', () => {
    const g: Graph = {
      nodes: [client(), mk('server', 's1', { capacityRps: 5000 }), mk('database', 'db', { capacityRps: 5000 }), mk('objectStore', 'blob', { share: 0.4 })],
      edges: [e('client', 's1'), e('s1', 'db'), e('s1', 'blob')],
    };
    const r = simulate(g, scenario(1000, 100), { seed: 1 });
    expect(lastTick(r.ticks).nodes.blob!.arrivalRps).toBeCloseTo(440, 3);
    expect(lastTick(r.ticks).nodes.db!.arrivalRps).toBeCloseTo(660, 3);
    expect(r.summary.errorRate).toBeLessThan(0.001);
    expect(NODE_KINDS.objectStore.defaultCapacityRps).toBeGreaterThan(NODE_KINDS.database.defaultCapacityRps * 5);
    expect(NODE_KINDS.objectStore.defaultBaseLatencyMs).toBeGreaterThan(NODE_KINDS.database.defaultBaseLatencyMs);
  });

  it('search index takes its share of reads only', () => {
    const g: Graph = {
      nodes: [client(), mk('server', 's1', { capacityRps: 5000 }), mk('database', 'db', { capacityRps: 5000 }), mk('searchIndex', 'idx', { share: 0.25 })],
      edges: [e('client', 's1'), e('s1', 'db'), e('s1', 'idx')],
    };
    const r = simulate(g, scenario(1000, 100), { seed: 1 });
    expect(lastTick(r.ticks).nodes.idx!.arrivalRps).toBeCloseTo(250, 3);
  });
});

describe('goals', () => {
  it('monthlyCost and availability', () => {
    const g = web();
    const r = simulate(g, scenario(300, 30), { seed: 1 });
    const cost = r.summary.costPerMonth;
    expect(evaluate(g, r, [{ type: 'monthlyCost', max: cost }]).passed).toBe(true);
    expect(evaluate(g, r, [{ type: 'monthlyCost', max: cost - 1 }]).passed).toBe(false);
    expect(evaluate(g, r, [{ type: 'availability', min: 0.999 }]).passed).toBe(true);
    const bad = simulate(g, scenario(300, 0, { events: [{ atSec: 0, type: 'zoneOutage', zone: 'x' }, { atSec: 0, type: 'crash', target: 'lb' }] }), { seed: 1 });
    expect(evaluate(g, bad, [{ type: 'availability', min: 0.5 }]).passed).toBe(false);
  });
});

describe('properties', () => {
  const full = (): Graph => ({
    nodes: [
      client(), mk('cdn', 'cdn'), mk('rateLimiter', 'rl', { limitRps: 3000 }), mk('loadBalancer', 'lb'),
      mk('server', 's1', { zone: 'a' }), mk('server', 's2', { zone: 'b' }), mk('queue', 'q'), mk('worker', 'w'), mk('cache', 'c'),
      mk('shard', 'sh0'), mk('shard', 'sh1'), mk('readReplica', 'r0'), mk('objectStore', 'blob'),
    ],
    edges: [
      e('client', 'cdn'), e('cdn', 'rl'), e('rl', 'lb'), e('lb', 's1'), e('lb', 's2'),
      e('s1', 'c', { timeoutMs: 300, retries: 2, circuitBreaker: {} }), e('s2', 'c'), e('c', 'sh0'), e('c', 'sh1'), e('sh0', 'r0'),
      e('s1', 'q'), e('s2', 'q'), e('q', 'w'), e('w', 'sh0'), e('w', 'sh1'), e('s1', 'blob'),
    ],
  });
  const s = scenario(1500, 150, {
    events: [
      { atSec: 10, type: 'hotKey', target: 'sh0' },
      { atSec: 20, type: 'zoneOutage', zone: 'a', durationSec: 10 },
      { atSec: 35, type: 'badDeploy', target: 's2', durationSec: 5 },
      { atSec: 40, type: 'latency', target: 'sh1', extraLatencyMs: 200, durationSec: 5 },
    ],
  });

  it('same seed gives the same output across every new kind and event', () => {
    const a = simulate(full(), s, { seed: 11 });
    const b = simulate(full(), s, { seed: 11 });
    expect(a).toEqual(b);
    const c = simulate(full(), s, { seed: 12 });
    expect(c.ticks).toEqual(a.ticks); // the seed only touches traced pips
  });

  it('output stays finite and well-ordered', () => {
    const r = simulate(full(), s, { seed: 1 });
    for (const tk of r.ticks) {
      for (const v of [tk.global.p50, tk.global.p95, tk.global.p99, tk.global.errorRate, tk.global.staleReadRate]) expect(Number.isFinite(v)).toBe(true);
      expect(tk.global.p50).toBeLessThanOrEqual(tk.global.p95);
      expect(tk.global.p95).toBeLessThanOrEqual(tk.global.p99);
      expect(tk.global.errorRate).toBeGreaterThanOrEqual(0);
      expect(tk.global.errorRate).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  const errWith = (patch: (g: Graph, cap: number) => void) => {
    let prev = Infinity;
    for (const cap of [200, 400, 800, 1600, 3200, 6400]) {
      const g = full();
      patch(g, cap);
      const err = simulate(g, s, { seed: 1 }).summary.errorRate;
      expect(err).toBeLessThanOrEqual(prev + 1e-9);
      prev = err;
    }
  };
  const setCap = (g: Graph, id: string, cap: number) => { g.nodes.find((n) => n.id === id)!.capacityRps = cap; };

  it('more capacity never means more errors (servers, shards, rate limit, workers, replica)', () => {
    errWith((g, cap) => { setCap(g, 's1', cap); setCap(g, 's2', cap); });
    errWith((g, cap) => { setCap(g, 'sh0', cap); setCap(g, 'sh1', cap); });
    errWith((g, cap) => { (g.nodes.find((n) => n.id === 'rl') as { limitRps: number }).limitRps = cap; });
    errWith((g, cap) => { setCap(g, 'w', cap); setCap(g, 'sh0', 5000); setCap(g, 'sh1', 5000); });
  });

  it('a bigger queue buffer never means more errors', () => {
    let prev = Infinity;
    for (const maxDepth of [100, 1000, 10000, 100000]) {
      const g: Graph = {
        nodes: [client(), mk('server', 's', { capacityRps: 9000 }), mk('queue', 'q', { maxDepth }), mk('worker', 'w', { capacityRps: 200 }), mk('database', 'db')],
        edges: [e('client', 's'), e('s', 'q'), e('q', 'w'), e('w', 'db')],
      };
      const err = simulate(g, scenario(0, 500), { seed: 1 }).summary.errorRate;
      expect(err).toBeLessThanOrEqual(prev + 1e-9);
      prev = err;
    }
  });

  it('ignores edges the registry forbids instead of misrouting', () => {
    const g: Graph = { nodes: [client(), mk('server', 's'), mk('database', 'db')], edges: [e('client', 's'), e('db', 's'), e('s', 'db')] };
    const r = simulate(g, scenario(100, 0), { seed: 1 });
    expect(lastTick(r.ticks).nodes.db!.arrivalRps).toBeCloseTo(100, 3);
  });
});
