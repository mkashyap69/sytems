import { isDataKind } from './graph';
import { NODE_KINDS, isEdgeAllowed, nodeCost } from './registry';
import { createRng } from './prng';
import type {
  CacheNode, CdnNode, EdgeSummary, GlobalMetrics, Graph, GraphNode, NodeKind, NodeMetrics, NodeSummary,
  ObjectStoreNode, Pip, PipHop, QueueNode, RateLimiterNode, ReadReplicaNode, RunSummary, Scenario,
  ScenarioEvent, SearchIndexNode, ShardNode, SimResult, TickMetrics,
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
/** Stale share of replica reads = lag seconds x write share x this. */
const STALE_K = 2;
const MAX_LAG_SEC = 3600;
/** Share of traffic a half-open circuit breaker lets through to test the target. */
const PROBE = 0.1;
const DEFAULT_HOT_SHARE = 0.7;
const DEFAULT_BAD_RATE = 0.5;
const MAX_SIDE_SHARE = 0.95;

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

/** Region of a node: explicit, else the zone without its last "-x" part ("us-east-a" -> "us-east"). */
function regionOf(n: GraphNode): string | undefined {
  if (n.region) return n.region;
  if (!n.zone) return undefined;
  const cut = n.zone.lastIndexOf('-');
  return cut > 0 ? n.zone.slice(0, cut) : n.zone;
}

const CLOSED = 0;
const OPEN = 1;
const HALF = 2;

interface EdgeRt {
  a: number;
  b: number;
  latencyMs: number;
  timeoutMs: number;
  retries: number;
  breaker: boolean;
  threshold: number;
  openSec: number;
  mode: number;
  openUntil: number;
  peakAmp: number;
  openTicks: number;
}

interface Action { t: number; seq: number; run: () => void }

export function simulate(graph: Graph, scenario: Scenario, opts: { seed: number }): SimResult {
  const tickMs = scenario.tickMs ?? 100;
  const dt = tickMs / 1000;
  const nTicks = Math.floor((scenario.durationSec * 1000) / tickMs);

  // ---- Wiring: keep only allowed edges, then order nodes so every edge points forward. ----
  const n0 = graph.nodes.length;
  const id0 = new Map<string, number>();
  graph.nodes.forEach((n, i) => id0.set(n.id, i));
  const cand: { a: number; b: number; e: Graph['edges'][number] }[] = [];
  const seenPair = new Set<number>();
  for (const e of graph.edges) {
    const a = id0.get(e.from);
    const b = id0.get(e.to);
    if (a === undefined || b === undefined || a === b) continue;
    if (!isEdgeAllowed(graph.nodes[a]!.kind, graph.nodes[b]!.kind)) continue;
    if (seenPair.has(a * n0 + b)) continue;
    seenPair.add(a * n0 + b);
    cand.push({ a, b, e });
  }
  const rank0 = (i: number) => NODE_KINDS[graph.nodes[i]!.kind].rank;
  const before = (i: number, j: number) => rank0(i) < rank0(j) || (rank0(i) === rank0(j) && i < j);
  const indeg = new Array<number>(n0).fill(0);
  for (const c of cand) indeg[c.b]!++;
  const done = new Array<boolean>(n0).fill(false);
  const orderIdx: number[] = [];
  while (orderIdx.length < n0) {
    let best = -1;
    for (let i = 0; i < n0; i++) if (!done[i] && indeg[i]! <= 0 && (best < 0 || before(i, best))) best = i;
    if (best < 0) for (let i = 0; i < n0; i++) if (!done[i] && (best < 0 || before(i, best))) best = i; // cycle
    done[best] = true;
    orderIdx.push(best);
    for (const c of cand) if (c.a === best && !done[c.b]) indeg[c.b]!--;
  }
  const nodes: GraphNode[] = orderIdx.map((i) => graph.nodes[i]!);
  const N = nodes.length;
  const pos = new Array<number>(n0);
  orderIdx.forEach((o, p) => (pos[o] = p));
  const idx = new Map<string, number>();
  nodes.forEach((n, i) => idx.set(n.id, i));
  const kd: NodeKind[] = nodes.map((n) => n.kind);

  const eid = new Int32Array(N * N).fill(-1);
  const edgeRt: EdgeRt[] = [];
  const succ: number[][] = nodes.map(() => []);
  const pred: number[][] = nodes.map(() => []);
  for (const c of cand) {
    const a = pos[c.a]!;
    const b = pos[c.b]!;
    if (a >= b) continue; // closes a cycle
    eid[a * N + b] = edgeRt.length;
    const cb = c.e.circuitBreaker;
    edgeRt.push({
      a, b,
      latencyMs: c.e.latencyMs ?? 0,
      timeoutMs: c.e.timeoutMs ?? 0,
      retries: Math.max(0, Math.floor(c.e.retries ?? 0)),
      breaker: !!cb,
      threshold: cb?.errorThreshold ?? 0.5,
      openSec: cb?.openSec ?? 5,
      mode: CLOSED, openUntil: 0, peakAmp: 1, openTicks: 0,
    });
    succ[a]!.push(b);
    pred[b]!.push(a);
  }
  const E = edgeRt.length;
  const cfgEdges = edgeRt.filter((e) => e.timeoutMs > 0 || e.retries > 0 || e.breaker);
  const eTot = new Float64Array(E).fill(1); // multiplier on total flow
  const eOrig = new Float64Array(E).fill(1); // multiplier on original-request flow
  const eLat = edgeRt.map((e) => e.latencyMs);

  const kindOf = (i: number) => kd[i]!;
  const uniq = (xs: number[]) => [...new Set(xs)];
  const dataSucc = (i: number) => succ[i]!.filter((j) => isDataKind(kindOf(j)));
  const replicasOf: number[][] = nodes.map((_, i) =>
    isDataKind(kindOf(i)) ? succ[i]!.filter((j) => kindOf(j) === 'readReplica') : [],
  );

  // Static routing tables.
  const readNext: number[][] = [];
  const writeNext: number[][] = [];
  const objSide: number[][] = [];
  const srchSide: number[][] = [];
  for (let i = 0; i < N; i++) {
    const k = kindOf(i);
    objSide.push([]);
    srchSide.push([]);
    if (k === 'client' || k === 'cdn' || k === 'rateLimiter' || k === 'loadBalancer') {
      readNext.push(succ[i]!);
      writeNext.push(succ[i]!);
    } else if (k === 'server') {
      const caches = succ[i]!.filter((j) => kindOf(j) === 'cache');
      const queues = succ[i]!.filter((j) => kindOf(j) === 'queue');
      let dbs = dataSucc(i);
      if (!dbs.length) dbs = uniq(caches.flatMap((c) => dataSucc(c)));
      objSide[i] = succ[i]!.filter((j) => kindOf(j) === 'objectStore');
      srchSide[i] = succ[i]!.filter((j) => kindOf(j) === 'searchIndex');
      readNext.push(caches.length ? caches : dbs);
      writeNext.push(queues.length ? queues : dbs);
    } else if (k === 'cache') {
      let miss = dataSucc(i);
      if (!miss.length) miss = uniq(pred[i]!.flatMap((p) => dataSucc(p)));
      readNext.push(miss);
      writeNext.push(miss);
    } else if (k === 'queue') {
      readNext.push([]);
      writeNext.push(succ[i]!.filter((j) => kindOf(j) === 'worker'));
    } else if (k === 'worker') {
      const d = dataSucc(i);
      readNext.push([]);
      writeNext.push(d.length ? d : succ[i]!);
    } else {
      readNext.push([]);
      writeNext.push([]);
    }
  }

  const byKind = new Map<NodeKind, number[]>();
  for (let i = 0; i < N; i++) {
    const l = byKind.get(kindOf(i));
    if (l) l.push(i);
    else byKind.set(kindOf(i), [i]);
  }
  const of = (...ks: NodeKind[]) => ks.flatMap((k) => byKind.get(k) ?? []);
  const cdnIdx = of('cdn');
  const queueIdx = of('queue');
  const replicaIdx = of('readReplica');
  const limiterIdx = of('rateLimiter');

  // ---- Dynamic state and event timeline. ----
  const crashed: boolean[] = new Array(N).fill(false);
  const zoneDown = new Int32Array(N);
  const isDown: boolean[] = new Array(N).fill(false);
  const prevDown: boolean[] = new Array(N).fill(false);
  const extraMs: number[] = new Array(N).fill(0);
  const bad: number[] = new Array(N).fill(0);
  const hot: number[] = new Array(N).fill(0);
  const warmStart: number[] = new Array(N).fill(0);
  const depth: number[] = new Array(N).fill(0);
  const errPrev: number[] = new Array(N).fill(0);
  const latPrev: number[] = nodes.map((n) => n.baseLatencyMs);
  const rhoPrev: number[] = new Array(N).fill(0);
  const spikes: number[] = [];
  const partitions: { a: string; b: string }[] = [];

  const inZone = (z: string) => nodes.map((n, i) => (n.zone === z ? i : -1)).filter((i) => i >= 0);
  const inRegion = (r: string | undefined) =>
    nodes.map((n, i) => (regionOf(n) !== undefined && (r === undefined || regionOf(n) === r) ? i : -1)).filter((i) => i >= 0);

  const actions: Action[] = [];
  let seq = 0;
  const push = (t: number, run: () => void) => actions.push({ t, seq: seq++, run });
  for (const ev of scenario.events as ScenarioEvent[]) {
    const tgt = ev.target !== undefined ? idx.get(ev.target) : undefined;
    const end = ev.durationSec !== undefined ? ev.atSec + ev.durationSec : undefined;
    const window = (start: () => void, stop: () => void) => {
      push(ev.atSec, start);
      if (end !== undefined) push(end, stop);
    };
    switch (ev.type) {
      case 'crash':
        if (tgt === undefined) break;
        window(() => { crashed[tgt] = true; }, () => { crashed[tgt] = false; });
        break;
      case 'recover':
        if (tgt === undefined) break;
        push(ev.atSec, () => { crashed[tgt] = false; extraMs[tgt] = 0; bad[tgt] = 0; hot[tgt] = 0; });
        break;
      case 'latency': {
        const set = ev.zone !== undefined ? inZone(ev.zone) : tgt !== undefined ? [tgt] : [];
        window(() => set.forEach((i) => { extraMs[i] = ev.extraLatencyMs ?? 0; }), () => set.forEach((i) => { extraMs[i] = 0; }));
        break;
      }
      case 'zoneOutage':
      case 'regionOutage': {
        const set = ev.type === 'zoneOutage' ? (ev.zone !== undefined ? inZone(ev.zone) : []) : inRegion(ev.region);
        window(() => set.forEach((i) => { zoneDown[i]!++; }), () => set.forEach((i) => { zoneDown[i]!--; }));
        break;
      }
      case 'partition': {
        if (ev.zone === undefined || ev.zoneB === undefined) break;
        const p = { a: ev.zone, b: ev.zoneB };
        window(() => partitions.push(p), () => { const k = partitions.indexOf(p); if (k >= 0) partitions.splice(k, 1); });
        break;
      }
      case 'trafficSpike': {
        const m = ev.multiplier ?? 1;
        window(() => spikes.push(m), () => { const k = spikes.indexOf(m); if (k >= 0) spikes.splice(k, 1); });
        break;
      }
      case 'hotKey':
        if (tgt === undefined) break;
        window(() => { hot[tgt] = ev.share ?? DEFAULT_HOT_SHARE; }, () => { hot[tgt] = 0; });
        break;
      case 'badDeploy':
        if (tgt === undefined) break;
        window(() => { bad[tgt] = ev.errorRate ?? DEFAULT_BAD_RATE; }, () => { bad[tgt] = 0; });
        break;
    }
  }
  actions.sort((a, b) => a.t - b.t || a.seq - b.seq);
  let nextAction = 0;

  const isCut = (i: number, j: number): boolean => {
    if (!partitions.length) return false;
    const za = nodes[i]!.zone;
    const zb = nodes[j]!.zone;
    if (za === undefined || zb === undefined || za === zb) return false;
    return partitions.some((p) => (p.a === za && p.b === zb) || (p.a === zb && p.b === za));
  };

  // ---- Per-tick flow arrays. T = total attempts (load), O = original requests (what the user sees). ----
  const rT = new Float64Array(N);
  const rO = new Float64Array(N);
  const wT = new Float64Array(N);
  const wO = new Float64Array(N);
  const wA = new Float64Array(N); // writes that came from queue workers (already acknowledged)
  const latW = new Float64Array(N);
  const flowW = new Float64Array(N);
  const clients = of('client');
  const ticks: TickMetrics[] = [];
  let offeredTotal = 0;
  let deliveredTotal = 0;
  let rejectedTotal = 0;
  let staleTotal = 0;
  let readServedTotal = 0;

  const send = (e: number, j: number, rt: number, ro: number, wt: number, wo: number, async = false) => {
    const mt = e >= 0 ? eTot[e]! : 1;
    const mo = e >= 0 ? eOrig[e]! : 1;
    rT[j]! += rt * mt;
    rO[j]! += ro * mo;
    wT[j]! += wt * mt;
    if (async) wA[j]! += wt * mt;
    else wO[j]! += wo * mo;
    if (e >= 0 && eLat[e]! > 0) {
      latW[j]! += (rt + wt) * mt * eLat[e]!;
      flowW[j]! += (rt + wt) * mt;
    } else flowW[j]! += (rt + wt) * mt;
  };

  /** Reachable and live targets (existing rule: if none are live, send to all reachable). */
  const pick = (i: number, targets: number[]): number[] => {
    const reach = partitions.length ? targets.filter((j) => !isCut(i, j)) : targets;
    const live = reach.filter((j) => !isDown[j]);
    return live.length ? live : reach;
  };
  const spreadEven = (i: number, targets: number[], rt: number, ro: number, wt: number, wo: number) => {
    const tg = pick(i, targets);
    const m = tg.length;
    for (const j of tg) send(eid[i * N + j]!, j, rt / m, ro / m, wt / m, wo / m);
  };

  /** Split across data nodes: shards by key skew, replicas share reads, dead non-shard nodes drop out. */
  const spreadData = (i: number, targets: number[], rt: number, ro: number, wt: number, wo: number, async = false) => {
    const n = targets.length;
    if (!n) return;
    const shards = targets.filter((j) => kindOf(j) === 'shard');
    const plain = targets.filter((j) => kindOf(j) !== 'shard');
    const sw = new Map<number, number>();
    for (const j of shards) sw.set(j, 1);
    if (shards.length > 1) {
      let h = 0;
      let hj = -1;
      for (const j of shards) {
        const v = Math.max((nodes[j] as ShardNode).skew ?? 0, hot[j]!);
        if (v > h) { h = v; hj = j; }
      }
      if (hj >= 0) {
        const m = shards.length;
        for (const j of shards) sw.set(j, m * ((1 - h) / m + (j === hj ? h : 0)));
      }
    }
    const reach = plain.filter((j) => !isCut(i, j));
    const live = reach.filter((j) => !isDown[j]);
    let use = live.length ? live : reach;
    // A down non-shard node with live replicas still takes the read path through its replicas.
    if (!live.length) use = reach;
    const frac = new Map<number, number>();
    for (const j of use) frac.set(j, plain.length / use.length / n);
    for (const j of shards) if (!isCut(i, j)) frac.set(j, sw.get(j)! / n);
    for (const [j, f] of frac) {
      const e = eid[i * N + j]!;
      if (wt + wo > 0 || async) {
        // writes go to the primary only
        send(e, j, 0, 0, wt * f, wo * f, async);
      }
      if (rt > 0 || ro > 0) {
        const reps = replicasOf[j]!;
        let grp = [j];
        if (reps.length) {
          grp = [j, ...reps].filter((x) => !isDown[x] && !isCut(i, x));
          if (!grp.length) grp = [j];
        }
        const m = grp.length;
        for (const x of grp) send(e, x, (rt * f) / m, (ro * f) / m, 0, 0);
      }
    }
  };


  for (let tick = 0; tick < nTicks; tick++) {
    const t = (tick * tickMs) / 1000;
    while (nextAction < actions.length && actions[nextAction]!.t <= t) actions[nextAction++]!.run();
    for (let i = 0; i < N; i++) {
      const d = crashed[i]! || zoneDown[i]! > 0;
      if (prevDown[i] && !d) warmStart[i] = t; // a restarted cache starts cold
      prevDown[i] = d;
      isDown[i] = d;
    }

    // Edge state: timeouts, retries and circuit breakers act on last tick's view of the target.
    for (const e of cfgEdges) {
      const k = eid[e.a * N + e.b]!;
      const err = isDown[e.b]! ? 1 : errPrev[e.b]!;
      let pt = 0;
      if (e.timeoutMs > 0) {
        const x = (latPrev[e.b]! + e.latencyMs) / e.timeoutMs;
        pt = x <= 0.6 ? 0 : x >= 1 ? 1 : (x - 0.6) / 0.4;
      }
      const fail = 1 - (1 - err) * (1 - pt);
      if (e.breaker) {
        if (e.mode === OPEN) {
          if (t >= e.openUntil) e.mode = HALF;
        } else if (e.mode === HALF) {
          if (fail > e.threshold) { e.mode = OPEN; e.openUntil = t + e.openSec; } else e.mode = CLOSED;
        } else if (fail > e.threshold) {
          e.mode = OPEN;
          e.openUntil = t + e.openSec;
        }
      }
      if (e.mode === OPEN) {
        eTot[k] = 0;
        eOrig[k] = 0;
        e.openTicks++;
      } else if (e.mode === HALF) {
        eTot[k] = PROBE;
        eOrig[k] = PROBE;
      } else {
        let attempts = 0;
        let p = 1;
        for (let a = 0; a <= e.retries; a++) { attempts += p; p *= fail; }
        const okAny = 1 - p;
        eTot[k] = attempts;
        eOrig[k] = Math.min(attempts, okAny / Math.max(1 - err, 0.02));
        if (attempts > e.peakAmp) e.peakAmp = attempts;
      }
    }

    const mult = trafficMultiplier(scenario, t) * spikes.reduce((a, b) => a * b, 1);
    const offR = scenario.traffic.readRps * mult;
    const offW = scenario.traffic.writeRps * mult;
    rT.fill(0); rO.fill(0); wT.fill(0); wO.fill(0); wA.fill(0); latW.fill(0); flowW.fill(0);
    for (const c of clients) {
      rT[c] = rO[c] = offR / clients.length;
      wT[c] = wO[c] = offW / clients.length;
    }

    let delR = 0;
    let delW = 0;
    let terminalFlow = 0;
    let hitFlow = 0;
    let cdnHitFlow = 0;
    let rejected = 0;
    let staleFlow = 0;
    let queueAccepted = 0;
    const nodeMetrics: Record<string, NodeMetrics> = {};
    const qLat: number[][] = new Array(N);

    for (let i = 0; i < N; i++) {
      const node = nodes[i]!;
      const k = kindOf(i);
      const rt = rT[i]!;
      const ro = rO[i]!;
      const wt = wT[i]!;
      const wo = wO[i]!;
      const arr = rt + wt;
      const down = isDown[i]!;
      const edgeLat = flowW[i]! > 0 ? latW[i]! / flowW[i]! : 0;

      // Rate limiters shed above the limit before anything else.
      let rejectFrac = 0;
      let load = arr;
      if (k === 'rateLimiter' && !down) {
        const limit = (node as RateLimiterNode).limitRps;
        if (arr > limit) rejectFrac = 1 - limit / arr;
        load = arr * (1 - rejectFrac);
      }
      const rho = down ? 0 : load / node.capacityRps;
      let errCap = down ? (arr > 0 ? 1 : 0) : rho > 1 ? 1 - 1 / rho : 0;
      if (bad[i]! > 0 && !down) errCap = 1 - (1 - errCap) * (1 - bad[i]!);

      // Queues: accept writes into the buffer; reject when full.
      let drain = 0;
      let drainCap = 0;
      let accepted = wt;
      if (k === 'queue') {
        const q = node as QueueNode;
        if (!down) {
          const space = Math.max(0, q.maxDepth - depth[i]!) / dt;
          accepted = Math.min(wt, space);
        } else accepted = 0;
        errCap = wt > 0 ? 1 - (1 - errCap) * (accepted / wt) : errCap;
      }
      let err = k === 'rateLimiter' && rejectFrac > 0 ? 1 - (1 - rejectFrac) * (1 - errCap) : errCap;
      if (down) err = arr > 0 ? 1 : 0;

      const lat = down
        ? Math.min(TIMEOUT_MS, node.baseLatencyMs + extraMs[i]!)
        : Math.min(TIMEOUT_MS, queueLatency(node.baseLatencyMs, rho) + extraMs[i]! + edgeLat);
      const hopMs = down ? 0 : edgeLat; // network time on the way in is not stretched by queueing
      const nodeLatForPath = down && arr > 0 ? TIMEOUT_MS : lat - hopMs;
      qLat[i] = TAIL.map(({ c, d }) =>
        Math.min(TIMEOUT_MS, nodeLatForPath * (c + d * Math.min(rho, 1)) + hopMs),
      );

      let hit: number | undefined;
      const rs = rt * (1 - err);
      const ws = wt * (1 - err);
      const rsO = ro * (1 - err);
      const wsO = wo * (1 - err);
      const m: NodeMetrics = { arrivalRps: arr, utilization: rho, latencyMs: lat, errorRate: err, up: !down };

      if (k === 'rateLimiter') {
        const rejectedRps = arr * rejectFrac;
        rejected += rejectedRps;
        m.utilization = down ? 0 : arr / Math.max((node as RateLimiterNode).limitRps, 1e-9);
        m.rejectedRps = rejectedRps;
        spreadEven(i, readNext[i]!, rs, rsO, ws, wsO);
      } else if (k === 'cache' || k === 'cdn') {
        const cn = node as CacheNode | CdnNode;
        const warm = down ? 0 : cn.hitRatioTarget * (1 - Math.exp(-(t - warmStart[i]!) / cn.warmupTauSec));
        const share = k === 'cdn' ? (cn as CdnNode).cacheableShare : 1;
        hit = warm * share;
        const hits = rs * hit;
        const hitsO = rsO * hit;
        if (k === 'cdn') cdnHitFlow += hits;
        else hitFlow += hits;
        delR += hitsO;
        const miss = readNext[i]!;
        const missR = rs - hits;
        const missO = rsO - hitsO;
        if (k === 'cache') {
          if (miss.length) spreadData(i, miss, missR, missO, ws, wsO);
        } else if (miss.length) spreadEven(i, miss, missR, missO, ws, wsO);
      } else if (isDataKind(k)) {
        delR += rsO;
        delW += wsO;
        // primary writes feed its replicas' lag
      } else if (k === 'readReplica') {
        const rn = node as ReadReplicaNode;
        const prim = pred[i]!;
        const pw = prim.reduce((s, p) => s + wT[p]!, 0);
        const pr = prim.reduce((s, p) => s + rT[p]! + replicasOf[p]!.reduce((q, x) => q + rT[x]!, 0), 0);
        const lagMs = rn.replicationLagMs * (1 + 4 * Math.max(0, rho - 0.7)) + extraMs[i]!;
        const stale = down ? 0 : Math.min(1, (lagMs / 1000) * (pw / Math.max(pw + pr, 1e-9)) * STALE_K);
        m.replicationLagMs = lagMs;
        m.staleRate = stale;
        delR += rsO;
        staleFlow += rsO * stale;
      } else if (k === 'objectStore' || k === 'searchIndex') {
        delR += rsO;
        delW += wsO;
      } else if (k === 'queue') {
        const ackO = wo * (1 - err);
        delW += ackO;
        queueAccepted += ws;
        const workers = writeNext[i]!;
        const live = workers.filter((j) => !isDown[j] && !isCut(i, j));
        drainCap = live.reduce((s, j) => s + nodes[j]!.capacityRps, 0);
        // Slow the drain when the data tier behind the workers is already past capacity.
        let pressure = 1;
        for (const j of live) for (const d of writeNext[j]!) pressure = Math.max(pressure, rhoPrev[d]!);
        const rate = drainCap / pressure;
        drain = down ? 0 : Math.min(rate, depth[i]! / dt + ws);
        depth[i] = Math.max(0, depth[i]! + (ws - drain) * dt);
        if (drain > 0 && live.length) {
          for (const j of live) send(eid[i * N + j]!, j, 0, 0, drain * (nodes[j]!.capacityRps / drainCap), 0, true);
        }
        m.queueDepth = depth[i]!;
        m.lagSec = down ? MAX_LAG_SEC : rate > 0 ? Math.min(MAX_LAG_SEC, depth[i]! / rate) : depth[i]! > 0 ? MAX_LAG_SEC : 0;
      } else if (k === 'worker') {
        const wn = writeNext[i]!;
        if (wn.length) {
          if (wn.some((j) => isDataKind(kindOf(j)))) spreadData(i, wn, 0, 0, ws, 0, true);
          else spreadEven(i, wn, 0, 0, ws, 0);
        }
      } else {
        // client, loadBalancer, server
        const rn = readNext[i]!;
        const wn = writeNext[i]!;
        let r1 = rs, r1o = rsO, w1 = ws, w1o = wsO;
        if (k === 'server') {
          let sr = 0;
          let sw = 0;
          for (const j of objSide[i]!) {
            const s = Math.min((nodes[j] as ObjectStoreNode).share ?? 0.3, MAX_SIDE_SHARE);
            send(eid[i * N + j]!, j, rs * s, rsO * s, ws * s, wsO * s);
            sr += s; sw += s;
          }
          for (const j of srchSide[i]!) {
            const s = Math.min((nodes[j] as SearchIndexNode).share ?? 0.2, MAX_SIDE_SHARE);
            send(eid[i * N + j]!, j, rs * s, rsO * s, 0, 0);
            sr += s;
          }
          sr = Math.min(sr, MAX_SIDE_SHARE);
          sw = Math.min(sw, MAX_SIDE_SHARE);
          r1 = rs * (1 - sr); r1o = rsO * (1 - sr); w1 = ws * (1 - sw); w1o = wsO * (1 - sw);
        }
        const routeClass = (targets: number[], cls: 'r' | 'w') => {
          const amt = cls === 'r' ? [r1, r1o, 0, 0] : [0, 0, w1, w1o];
          if (!targets.length) return;
          const first = kindOf(targets[0]!);
          if (k === 'server' && (first === 'database' || first === 'shard')) spreadData(i, targets, amt[0]!, amt[1]!, amt[2]!, amt[3]!);
          else spreadEven(i, targets, amt[0]!, amt[1]!, amt[2]!, amt[3]!);
        };
        if (rn.length) routeClass(rn, 'r');
        else if (k === 'server') {
          delR += r1o;
          terminalFlow += r1;
        }
        if (wn.length) routeClass(wn, 'w');
        else if (k === 'server') {
          delW += w1o;
          terminalFlow += w1;
        }
      }

      if (hit !== undefined) m.hitRatio = hit;
      nodeMetrics[node.id] = m;
      errPrev[i] = down ? 1 : err;
      latPrev[i] = lat;
      rhoPrev[i] = rho;
    }

    // Compose path latencies per quantile from flow-weighted tier latencies.
    const flowOf = (kinds: NodeKind[], cls: 'r' | 'w'): number => {
      let wt = 0;
      for (const kk of kinds) for (const i of byKind.get(kk) ?? []) wt += cls === 'r' ? rT[i]! : wT[i]! - wA[i]!;
      return wt;
    };
    const tierSum = (kinds: NodeKind[], cls: 'r' | 'w', q: number): number => {
      let s = 0;
      let wt = 0;
      for (const kk of kinds) {
        for (const i of byKind.get(kk) ?? []) {
          const f = cls === 'r' ? rT[i]! : wT[i]! - wA[i]!;
          s += f * qLat[i]![q]!;
          wt += f;
        }
      }
      return wt > 0 ? s / wt : 0;
    };
    const cachePresent = flowOf(['cache'], 'r') > 0;
    const DATA: NodeKind[] = ['database', 'shard', 'readReplica'];
    const PRIMARY: NodeKind[] = ['database', 'shard'];
    const front = (cls: 'r' | 'w', q: number) =>
      NET_MS + tierSum(['cdn'], cls, q) + tierSum(['rateLimiter'], cls, q) + tierSum(['loadBalancer'], cls, q) + tierSum(['server'], cls, q);
    const paths: { weight: number; q: number[] }[] = [];
    const Q3 = [0, 1, 2];
    if (cdnHitFlow > 0) paths.push({ weight: cdnHitFlow, q: Q3.map((q) => NET_MS + tierSum(['cdn'], 'r', q)) });
    if (hitFlow > 0) paths.push({ weight: hitFlow, q: Q3.map((q) => front('r', q) + tierSum(['cache'], 'r', q)) });
    const dataReads = flowOf(DATA, 'r');
    if (dataReads > 0) {
      paths.push({
        weight: dataReads,
        q: Q3.map((q) => front('r', q) + (cachePresent ? tierSum(['cache'], 'r', q) : 0) + tierSum(DATA, 'r', q)),
      });
    }
    const dataWrites = flowOf(PRIMARY, 'w');
    if (dataWrites > 0) paths.push({ weight: dataWrites, q: Q3.map((q) => front('w', q) + tierSum(PRIMARY, 'w', q)) });
    if (queueAccepted > 0) paths.push({ weight: queueAccepted, q: Q3.map((q) => front('w', q) + tierSum(['queue'], 'w', q)) });
    for (const sk of ['objectStore', 'searchIndex'] as NodeKind[]) {
      const rf = flowOf([sk], 'r');
      const wf = flowOf([sk], 'w');
      if (rf > 0) paths.push({ weight: rf, q: Q3.map((q) => front('r', q) + tierSum([sk], 'r', q)) });
      if (wf > 0) paths.push({ weight: wf, q: Q3.map((q) => front('w', q) + tierSum([sk], 'w', q)) });
    }
    if (terminalFlow > 0) paths.push({ weight: terminalFlow, q: Q3.map((q) => front('r', q)) });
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
    const delivered = delR + delW;
    const servedFlow = Math.min(delivered, offered);
    let lagMax = 0;
    let depthSum = 0;
    for (const i of queueIdx) {
      lagMax = Math.max(lagMax, nodeMetrics[nodes[i]!.id]!.lagSec ?? 0);
      depthSum += depth[i]!;
    }
    const stale = delR > 0 ? Math.min(1, staleFlow / delR) : 0;
    const g: GlobalMetrics = {
      rps: offered,
      servedRps: servedFlow,
      p50,
      p95,
      p99,
      errorRate: offered > 0 ? Math.max(0, 1 - servedFlow / offered) : 0,
      rejectedRps: rejected,
      staleReadRate: stale,
      queueLagSec: lagMax,
      queueDepth: depthSum,
    };
    offeredTotal += offered;
    deliveredTotal += servedFlow;
    rejectedTotal += rejected;
    staleTotal += staleFlow;
    readServedTotal += delR;
    ticks.push({ tick, tSec: t, global: g, nodes: nodeMetrics });
  }

  // ---- Summary. ----
  const grace = Math.floor(nTicks * 0.1);
  let p50Ms = 0, p95Ms = 0, p99Ms = 0, peakErr = 0, peakLag = 0;
  ticks.forEach((tk, i) => {
    if (i >= grace) {
      p50Ms = Math.max(p50Ms, tk.global.p50);
      p95Ms = Math.max(p95Ms, tk.global.p95);
      p99Ms = Math.max(p99Ms, tk.global.p99);
    }
    peakErr = Math.max(peakErr, tk.global.errorRate);
    peakLag = Math.max(peakLag, tk.global.queueLagSec);
  });
  const perNode: Record<string, NodeSummary> = {};
  for (const n of nodes) {
    let sum = 0, peak = 0, at = 0, lag = 0, dep = 0, lagMs = 0, rej = 0, arrSum = 0, staleSum = 0, readSum = 0;
    for (const tk of ticks) {
      const nm = tk.nodes[n.id]!;
      const u = nm.utilization;
      sum += u;
      if (u > peak) { peak = u; at = tk.tSec; }
      if (nm.lagSec !== undefined) lag = Math.max(lag, nm.lagSec);
      if (nm.queueDepth !== undefined) dep = Math.max(dep, nm.queueDepth);
      if (nm.replicationLagMs !== undefined) lagMs = Math.max(lagMs, nm.replicationLagMs);
      if (nm.rejectedRps !== undefined) rej += nm.rejectedRps;
      arrSum += nm.arrivalRps;
      if (nm.staleRate !== undefined) { staleSum += nm.staleRate * nm.arrivalRps; readSum += nm.arrivalRps; }
    }
    const s: NodeSummary = { avgUtilization: ticks.length ? sum / ticks.length : 0, peakUtilization: peak, peakAtSec: at };
    if (n.kind === 'queue') { s.peakQueueLagSec = lag; s.peakQueueDepth = dep; }
    if (n.kind === 'rateLimiter') s.rejectedShare = arrSum > 0 ? rej / arrSum : 0;
    if (n.kind === 'readReplica') { s.peakReplicationLagMs = lagMs; s.staleShare = readSum > 0 ? staleSum / readSum : 0; }
    perNode[n.id] = s;
  }
  const edges: Record<string, EdgeSummary> = {};
  for (const e of cfgEdges) {
    const from = nodes[e.a]!.id;
    const to = nodes[e.b]!.id;
    edges[`${from}->${to}`] = { from, to, peakAmplification: e.peakAmp, breakerOpenSec: e.openTicks * dt };
  }
  const summary: RunSummary = {
    p50Ms, p95Ms, p99Ms,
    errorRate: offeredTotal > 0 ? Math.max(0, 1 - deliveredTotal / offeredTotal) : 0,
    peakErrorRate: peakErr,
    costPerMonth: nodes.reduce((s, n) => s + nodeCost(n), 0),
    perNode,
    staleReadRate: readServedTotal > 0 ? Math.min(1, staleTotal / readServedTotal) : 0,
    peakQueueLagSec: peakLag,
    rejectedRate: offeredTotal > 0 ? Math.min(1, rejectedTotal / offeredTotal) : 0,
    edges,
  };
  void cdnIdx; void replicaIdx; void limiterIdx;

  // ---- Pips: a few traced requests, the only part that uses the PRNG. ----
  const rng = createRng(opts.seed);
  const pips: Pip[] = [];
  const readShare = scenario.traffic.readRps / Math.max(scenario.traffic.readRps + scenario.traffic.writeRps, 1e-9);
  if (nTicks > 0 && clients.length > 0) {
    for (let kx = 0; kx < PIP_COUNT; kx++) {
      const tk = ticks[Math.min(nTicks - 1, Math.floor(((kx + 0.5) / PIP_COUNT) * nTicks))]!;
      const isRead = rng() < readShare;
      const hops: PipHop[] = [];
      let total = 0;
      let cur: number | undefined = clients[Math.floor(rng() * clients.length)];
      let outcome: Pip['outcome'] = 'delivered';
      while (cur !== undefined) {
        if (isRead && isDataKind(kindOf(cur)) && replicasOf[cur]!.length) {
          const grp = [cur, ...replicasOf[cur]!].filter((x) => tk.nodes[nodes[x]!.id]!.up);
          if (grp.length) cur = grp[Math.floor(rng() * grp.length)]!;
        }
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
        } else if ((node.kind === 'cache' || node.kind === 'cdn') && isRead) {
          if (rng() < (m.hitRatio ?? 0)) { hopOutcome = 'hit'; stop = true; } else hopOutcome = 'miss';
        }
        hops.push({ nodeId: node.id, latencyMs: lat, outcome: hopOutcome });
        if (stop || node.kind === 'queue') break; // a queued write is acknowledged here
        let next: number[] = (isRead ? readNext[cur] : writeNext[cur])!;
        if (node.kind === 'server') {
          const side = [...objSide[cur]!, ...(isRead ? srchSide[cur]! : [])];
          if (side.length && rng() < 0.15) next = side;
        }
        if (!next.length) break;
        const cand2 = next.filter((j) => tk.nodes[nodes[j]!.id]!.up);
        const pool = cand2.length ? cand2 : next;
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
