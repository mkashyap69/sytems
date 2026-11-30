import { singlePointsOfFailure } from './graph';
import type { Graph, GraphNode, SimResult } from './types';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const label = (n: GraphNode) => `The ${n.plainName} (${n.realName.toLowerCase()})`;

export interface ExplainOptions {
  /** Mention single points of failure. Turn on for levels that teach reliability. */
  reliability?: boolean;
}

export function explain(graph: Graph, result: SimResult, opts: ExplainOptions = {}): string[] {
  const out: string[] = [];
  const hasCache = graph.nodes.some((n) => n.kind === 'cache');
  const servers = graph.nodes.filter((n) => n.kind === 'server').length;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const shards = graph.nodes.filter((n) => n.kind === 'shard');
  const nodes = graph.nodes
    .filter((n) => n.kind !== 'client')
    .map((n) => ({ n, s: result.summary.perNode[n.id] }))
    .filter((x): x is { n: typeof x.n; s: NonNullable<typeof x.s> } => x.s !== undefined)
    .sort((a, b) => b.s.peakUtilization - a.s.peakUtilization);

  for (const { n, s } of nodes) {
    const name = label(n);
    if (n.kind === 'rateLimiter' || n.kind === 'queue') continue; // explained below
    if (s.peakUtilization > 1) {
      let msg = `${name} is at ${pct(s.peakUtilization)} of what it can handle.`;
      if (n.kind === 'shard') {
        const peers = shards.filter((o) => o.id !== n.id).map((o) => result.summary.perNode[o.id]?.peakUtilization ?? 0);
        if (peers.length && peers.every((u) => u < 0.6)) {
          msg += ' The other shards are quiet: one popular key is landing on this one. Split that key or cache it.';
        } else msg += ' Add shards or capacity.';
      } else if (n.kind === 'database' && !hasCache) msg += " Reads aren't cached yet.";
      else if (n.kind === 'database') msg += ' Even with the cache, too much reaches it; add capacity or raise the hit ratio.';
      else if (n.kind === 'server' && servers === 1) msg += ' Add a second server behind a load balancer.';
      else if (n.kind === 'worker') msg += ' Add more workers.';
      else msg += ' Add more capacity or spread the load.';
      out.push(msg);
    } else if (s.peakUtilization > 0.8) {
      out.push(`${name} is running hot at ${pct(s.peakUtilization)}. A small spike would push it over.`);
    }
  }

  for (const n of graph.nodes) {
    const s = result.summary.perNode[n.id];
    if (!s) continue;
    if (n.kind === 'queue' && (s.peakQueueLagSec ?? 0) > 1) {
      const lag = Math.round(s.peakQueueLagSec ?? 0);
      const workers = graph.nodes.filter((w) => w.kind === 'worker').length;
      out.push(
        `${label(n)} is ${lag} second${lag === 1 ? '' : 's'} behind: ${workers ? 'add workers' : 'it has no workers, so nothing is picking tickets up'}.`,
      );
    } else if (n.kind === 'queue' && (s.peakQueueDepth ?? 0) > 0) {
      out.push(`${label(n)} soaked up a burst (up to ${Math.round(s.peakQueueDepth ?? 0)} waiting) and kept up.`);
    }
    if (n.kind === 'rateLimiter' && (s.rejectedShare ?? 0) > 0.001) {
      const limit = 'limitRps' in n ? n.limitRps : 0;
      out.push(`${label(n)} turned away ${pct(s.rejectedShare ?? 0)} of requests above its limit of ${Math.round(limit)} per second. That keeps the load behind it safe.`);
    }
    if (n.kind === 'readReplica' && (s.staleShare ?? 0) > 0.01) {
      out.push(`${label(n)} served old data on ${pct(s.staleShare ?? 0)} of its reads: it trails the main storeroom by up to ${Math.round(s.peakReplicationLagMs ?? 0)} ms. Read-your-own-writes needs the main copy.`);
    }
  }

  for (const [key, e] of Object.entries(result.summary.edges)) {
    const from = byId.get(e.from);
    const to = byId.get(e.to);
    if (!from || !to) continue;
    if (e.peakAmplification >= 1.5) {
      out.push(`Retries from ${from.plainName} to ${to.plainName} multiplied the load by ${e.peakAmplification.toFixed(1)}x at peak. Each failure caused more traffic: a retry storm.`);
    }
    if (e.breakerOpenSec > 0) {
      out.push(`The circuit breaker between ${from.plainName} and ${to.plainName} opened for ${Math.round(e.breakerOpenSec)} seconds, so ${to.plainName} got time to recover instead of drowning.`);
    }
    void key;
  }

  for (const n of opts.reliability ? singlePointsOfFailure(graph) : []) {
    out.push(`${label(n)} is a single point of failure: if it goes down, nothing gets through.`);
  }

  for (const ev of result.scenario.events) {
    if (ev.type !== 'zoneOutage' && ev.type !== 'regionOutage') continue;
    const where = ev.type === 'zoneOutage' ? `zone ${ev.zone}` : `region ${ev.region ?? 'everywhere'}`;
    let worst = 0;
    for (const tk of result.ticks) if (tk.tSec >= ev.atSec) worst = Math.max(worst, tk.global.errorRate);
    if (worst > 0.05) out.push(`When ${where} went dark, up to ${pct(worst)} of requests failed. Keep a full copy of the path in a second ${ev.type === 'zoneOutage' ? 'zone' : 'region'}.`);
    else out.push(`${where[0]!.toUpperCase()}${where.slice(1)} went dark and the rest of the city carried on.`);
  }

  if (result.summary.errorRate > 0.01) {
    out.push(`${pct(result.summary.errorRate)} of requests failed during the run.`);
  }

  for (const n of graph.nodes) {
    if (n.kind !== 'cache' && n.kind !== 'cdn') continue;
    const last = result.ticks[result.ticks.length - 1]?.nodes[n.id]?.hitRatio;
    if (last === undefined) continue;
    out.push(
      n.kind === 'cache'
        ? `${label(n)} answers ${pct(last)} of reads by the end. It starts empty and warms up over time.`
        : `${label(n)} answers ${pct(last)} of all reads at the edge, so they never reach the kitchen. It starts empty and warms up.`,
    );
  }

  if (!out.length) out.push('Everything ran comfortably, with room to spare for a spike.');
  return out;
}
