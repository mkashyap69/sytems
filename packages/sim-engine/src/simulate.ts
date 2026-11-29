import { KIND_RANK, nodeCost } from './graph';
import { createRng } from './prng';
import type {
  CacheNode, GlobalMetrics, Graph, GraphNode, NodeMetrics, NodeSummary, Pip, PipHop,
  RunSummary, Scenario, SimResult, TickMetrics,
} from './types';

const TIMEOUT_MS = 2000;
const NET_MS = 2;
const PIP_COUNT = 8;
/** Per-quantile tail factor: c + d * min(rho, 1). Coefficients grow with q, so p50 <= p95 <= p99. */
const TAIL = [
  { c: 0.7, d: 0.3 },
  { c: 1.2, d: 0.8 },
  { c: 1.5, d: 1.5 },
] as const;
const QUANTILES = [0.5, 0.95, 0.99] as const;

export function queueLatency(baseMs: number, rho: number): number {
  return baseMs / (1 - Math.min(rho, 0.97));
}

function trafficMultiplier(s: Scenario, t: number): number {
  const { curve, spike } = s.traffic;
  if (curve === 'spike' && spike && t >= spike.atSec && t < spike.atSec + spike.durationSec) {
    return spike.multiplier;
  }
  if (curve === 'ramp') return 1 + (2 * t) / Math.max(s.durationSec, 1e-9);
  return 1;
}

export function simulate(graph: Graph, scenario: Scenario, opts: { seed: number }): SimResult {
  const tickMs = scenario.tickMs ?? 100;
  const nTicks = Math.floor((scenario.durationSec * 1000) / tickMs);

  // Process nodes tier by tier: client, LB, server, cache, database.
  const nodes: GraphNode[] = graph.nodes
    .map((n, i) => ({ n, i }))
    .sort((a, b) => KIND_RANK[a.n.kind] - KIND_RANK[b.n.kind] || a.i - b.i)
    .map((x) => x.n);
  const N = nodes.length;
  const idx = new Map<string, number>();
  nodes.forEach((n, i) => idx.set(n.id, i));

  const succ: number[][] = nodes.map(() => []);
  const pred: number[][] = nodes.map(() => []);
  for (const e of graph.edges) {
    const a = idx.get(e.from);
    const b = idx.get(e.to);
    if (a === undefined || b === undefined) continue;
    if (KIND_RANK[nodes[b]!.kind] <= KIND_RANK[nodes[a]!.kind]) continue;
    succ[a]!.push(b);
    pred[b]!.push(a);
  }
  const kindOf = (i: number) => nodes[i]!.kind;
  const dbSucc = (i: number) => succ[i]!.filter((j) => kindOf(j) === 'database');
  const uniq = (xs: number[]) => [...new Set(xs)];

  // Static routing tables for reads and writes.
  const readNext: number[][] = [];
  const writeNext: number[][] = [];
  for (let i = 0; i < N; i++) {
    const k = kindOf(i);
    if (k === 'client' || k === 'loadBalancer') {
      readNext.push(succ[i]!);
      writeNext.push(succ[i]!);
    } else if (k === 'server') {
      const caches = succ[i]!.filter((j) => kindOf(j) === 'cache');
      let dbs = dbSucc(i);
      if (!dbs.length) dbs = uniq(caches.flatMap((c) => dbSucc(c)));
      readNext.push(caches.length ? caches : dbs);
      writeNext.push(dbs);
    } else if (k === 'cache') {
      let miss = dbSucc(i);
      if (!miss.length) miss = uniq(pred[i]!.flatMap((p) => dbSucc(p)));
      readNext.push(miss);
      writeNext.push(miss);
    } else {
      readNext.push([]);
      writeNext.push([]);
    }
  }

  const crashed: boolean[] = new Array(N).fill(false);
  const extraMs: number[] = new Array(N).fill(0);
  const warmStart: number[] = new Array(N).fill(0);
  const events = scenario.events
    .filter((e) => idx.has(e.target))
    .slice()
    .sort((a, b) => a.atSec - b.atSec);
  let nextEvent = 0;

  const readIn = new Float64Array(N);
  const writeIn = new Float64Array(N);
  const clients = nodes.map((n, i) => (n.kind === 'client' ? i : -1)).filter((i) => i >= 0);
  const ticks: TickMetrics[] = [];
  let offeredTotal = 0;
  let deliveredTotal = 0;

  const liveOrAll = (targets: number[]): number[] => {
    const live = targets.filter((j) => !crashed[j]);
    return live.length ? live : targets;
  };

  for (let tick = 0; tick < nTicks; tick++) {
    const t = (tick * tickMs) / 1000;
    while (nextEvent < events.length && events[nextEvent]!.atSec <= t) {
      const ev = events[nextEvent++]!;
      const i = idx.get(ev.target)!;
      if (ev.type === 'crash') crashed[i] = true;
      else if (ev.type === 'recover') {
        if (crashed[i]) warmStart[i] = t; // a restarted cache starts cold
        crashed[i] = false;
        extraMs[i] = 0;
      } else extraMs[i] = ev.extraLatencyMs ?? 0;
    }

    const mult = trafficMultiplier(scenario, t);
    const offR = scenario.traffic.readRps * mult;
    const offW = scenario.traffic.writeRps * mult;
    readIn.fill(0);
    writeIn.fill(0);
    for (const c of clients) {
      readIn[c] = offR / clients.length;
      writeIn[c] = offW / clients.length;
    }

    let delivered = 0;
    let terminalFlow = 0;
    let hitFlow = 0;
    const nodeMetrics: Record<string, NodeMetrics> = {};
    const qLat: number[][] = new Array(N);

    for (let i = 0; i < N; i++) {
      const node = nodes[i]!;
      const r = readIn[i]!;
      const w = writeIn[i]!;
      const arr = r + w;
      const isDown = crashed[i]!;
      const rho = isDown ? 0 : arr / node.capacityRps;
      const err = isDown ? (arr > 0 ? 1 : 0) : rho > 1 ? 1 - 1 / rho : 0;
      const lat = isDown
        ? Math.min(TIMEOUT_MS, node.baseLatencyMs + extraMs[i]!)
        : Math.min(TIMEOUT_MS, queueLatency(node.baseLatencyMs, rho) + extraMs[i]!);
      const nodeLatForPath = isDown && arr > 0 ? TIMEOUT_MS : lat;
      qLat[i] = TAIL.map(({ c, d }) =>
        Math.min(TIMEOUT_MS, nodeLatForPath * (c + d * Math.min(rho, 1))),
      );

      let hit: number | undefined;
      const rs = r * (1 - err);
      const ws = w * (1 - err);
      if (node.kind === 'cache') {
        const cn = node as CacheNode;
        hit = isDown ? 0 : cn.hitRatioTarget * (1 - Math.exp(-(t - warmStart[i]!) / cn.warmupTauSec));
        const hits = rs * hit;
        hitFlow += hits;
        delivered += hits;
        const miss = readNext[i]!;
        if (miss.length) {
          const tg = liveOrAll(miss);
          for (const j of tg) readIn[j]! += (rs - hits) / tg.length;
        }
        const wt = liveOrAll(writeNext[i]!);
        for (const j of wt) writeIn[j]! += ws / wt.length;
      } else if (node.kind === 'database') {
        delivered += rs + ws;
      } else {
        const rn = readNext[i]!;
        const wn = writeNext[i]!;
        if (rn.length) {
          const tg = liveOrAll(rn);
          for (const j of tg) readIn[j]! += rs / tg.length;
        } else if (node.kind === 'server') {
          delivered += rs;
          terminalFlow += rs;
        }
        if (wn.length) {
          const tg = liveOrAll(wn);
          for (const j of tg) writeIn[j]! += ws / tg.length;
        } else if (node.kind === 'server') {
          delivered += ws;
          terminalFlow += ws;
        }
      }

      const m: NodeMetrics = {
        arrivalRps: arr,
        utilization: rho,
        latencyMs: lat,
        errorRate: err,
        up: !isDown,
      };
      if (hit !== undefined) m.hitRatio = hit;
      nodeMetrics[node.id] = m;
    }

    // Compose path latencies per quantile from flow-weighted tier latencies.
    const tierSum = (kind: string, cls: 'r' | 'w', q: number): number => {
      let s = 0;
      let wt = 0;
      for (let i = 0; i < N; i++) {
        if (nodes[i]!.kind !== kind) continue;
        const f = cls === 'r' ? readIn[i]! : writeIn[i]!;
        s += f * qLat[i]![q]!;
        wt += f;
      }
      return wt > 0 ? s / wt : 0;
    };
    const tierFlow = (kind: string, cls: 'r' | 'w'): number => {
      let wt = 0;
      for (let i = 0; i < N; i++) if (nodes[i]!.kind === kind) wt += cls === 'r' ? readIn[i]! : writeIn[i]!;
      return wt;
    };
    const cachePresent = tierFlow('cache', 'r') > 0;
    const dbReads = tierFlow('database', 'r');
    const dbWrites = tierFlow('database', 'w');
    const paths: { weight: number; q: number[] }[] = [];
    const front = (cls: 'r' | 'w', q: number) =>
      NET_MS + tierSum('loadBalancer', cls, q) + tierSum('server', cls, q);
    if (hitFlow > 0) {
      paths.push({ weight: hitFlow, q: [0, 1, 2].map((q) => front('r', q) + tierSum('cache', 'r', q)) });
    }
    if (dbReads > 0) {
      paths.push({
        weight: dbReads,
        q: [0, 1, 2].map((q) => front('r', q) + (cachePresent ? tierSum('cache', 'r', q) : 0) + tierSum('database', 'r', q)),
      });
    }
    if (dbWrites > 0) {
      paths.push({ weight: dbWrites, q: [0, 1, 2].map((q) => front('w', q) + tierSum('database', 'w', q)) });
    }
    if (terminalFlow > 0) {
      paths.push({ weight: terminalFlow, q: [0, 1, 2].map((q) => front('r', q)) });
    }
    const pct = [0, 1, 2].map((qi) => {
      if (!paths.length) return TIMEOUT_MS;
      const tail = 1 - QUANTILES[qi]!;
      const total = paths.reduce((s, p) => s + p.weight, 0);
      if (qi === 0) return paths.reduce((s, p) => s + p.weight * p.q[0]!, 0) / total;
      const sorted = [...paths].sort((a, b) => b.q[qi]! - a.q[qi]!);
      let acc = 0;
      for (const p of sorted) {
        acc += p.weight / total;
        if (acc >= tail) return Math.min(TIMEOUT_MS, p.q[qi]!);
      }
      return Math.min(TIMEOUT_MS, sorted[sorted.length - 1]!.q[qi]!);
    });
    const p50 = pct[0]!;
    const p95 = Math.max(p50, pct[1]!);
    const p99 = Math.max(p95, pct[2]!);

    const offered = offR + offW;
    const servedFlow = Math.min(delivered, offered);
    const g: GlobalMetrics = {
      rps: offered,
      servedRps: servedFlow,
      p50,
      p95,
      p99,
      errorRate: offered > 0 ? Math.max(0, 1 - servedFlow / offered) : 0,
    };
    offeredTotal += offered;
    deliveredTotal += servedFlow;
    ticks.push({ tick, tSec: t, global: g, nodes: nodeMetrics });
  }

  // Summary.
  const grace = Math.floor(nTicks * 0.1);
  let p50Ms = 0, p95Ms = 0, p99Ms = 0, peakErr = 0;
  ticks.forEach((tk, i) => {
    if (i >= grace) {
      p50Ms = Math.max(p50Ms, tk.global.p50);
      p95Ms = Math.max(p95Ms, tk.global.p95);
      p99Ms = Math.max(p99Ms, tk.global.p99);
    }
    peakErr = Math.max(peakErr, tk.global.errorRate);
  });
  const perNode: Record<string, NodeSummary> = {};
  for (const n of nodes) {
    let sum = 0, peak = 0, at = 0;
    for (const tk of ticks) {
      const u = tk.nodes[n.id]!.utilization;
      sum += u;
      if (u > peak) { peak = u; at = tk.tSec; }
    }
    perNode[n.id] = { avgUtilization: ticks.length ? sum / ticks.length : 0, peakUtilization: peak, peakAtSec: at };
  }
  const summary: RunSummary = {
    p50Ms, p95Ms, p99Ms,
    errorRate: offeredTotal > 0 ? Math.max(0, 1 - deliveredTotal / offeredTotal) : 0,
    peakErrorRate: peakErr,
    costPerMonth: nodes.reduce((s, n) => s + nodeCost(n), 0),
    perNode,
  };

  // Pips: a few traced requests, the only part that uses the PRNG.
  const rng = createRng(opts.seed);
  const pips: Pip[] = [];
  const readShare = scenario.traffic.readRps / Math.max(scenario.traffic.readRps + scenario.traffic.writeRps, 1e-9);
  if (nTicks > 0 && clients.length > 0) {
    for (let k = 0; k < PIP_COUNT; k++) {
      const tk = ticks[Math.min(nTicks - 1, Math.floor(((k + 0.5) / PIP_COUNT) * nTicks))]!;
      const isRead = rng() < readShare;
      const hops: PipHop[] = [];
      let total = 0;
      let cur: number | undefined = clients[Math.floor(rng() * clients.length)];
      let outcome: Pip['outcome'] = 'delivered';
      while (cur !== undefined) {
        const node = nodes[cur]!;
        const m = tk.nodes[node.id]!;
        const lat = node.kind === 'client' ? 0 : m.latencyMs * (0.7 + 0.6 * rng());
        total += lat;
        let hopOutcome: PipHop['outcome'] = 'ok';
        let stop = false;
        if (rng() < m.errorRate) {
          hopOutcome = 'error';
          outcome = 'dropped';
          stop = true;
        } else if (node.kind === 'cache' && isRead) {
          if (rng() < (m.hitRatio ?? 0)) { hopOutcome = 'hit'; stop = true; } else hopOutcome = 'miss';
        }
        hops.push({ nodeId: node.id, latencyMs: lat, outcome: hopOutcome });
        if (stop) break;
        const next: number[] = (isRead ? readNext[cur] : writeNext[cur])!;
        if (!next.length) break;
        const cand = next.filter((j) => tk.nodes[nodes[j]!.id]!.up);
        const pool = cand.length ? cand : next;
        cur = pool[Math.floor(rng() * pool.length)];
      }
      pips.push({ atSec: tk.tSec, kind: isRead ? 'read' : 'write', hops, totalMs: total, outcome });
    }
  }

  return {
    seed: opts.seed,
    tickMs,
    durationSec: scenario.durationSec,
    scenario,
    ticks,
    summary,
    pips,
  };
}
