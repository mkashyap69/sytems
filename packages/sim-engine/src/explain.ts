import { singlePointsOfFailure } from './graph';
import type { Graph, SimResult } from './types';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export interface ExplainOptions {
  /** Mention single points of failure. Turn on for levels that teach reliability. */
  reliability?: boolean;
}

export function explain(graph: Graph, result: SimResult, opts: ExplainOptions = {}): string[] {
  const out: string[] = [];
  const hasCache = graph.nodes.some((n) => n.kind === 'cache');
  const servers = graph.nodes.filter((n) => n.kind === 'server').length;
  const nodes = graph.nodes
    .filter((n) => n.kind !== 'client')
    .map((n) => ({ n, s: result.summary.perNode[n.id] }))
    .filter((x): x is { n: typeof x.n; s: NonNullable<typeof x.s> } => x.s !== undefined)
    .sort((a, b) => b.s.peakUtilization - a.s.peakUtilization);

  for (const { n, s } of nodes) {
    const name = `The ${n.plainName} (${n.realName.toLowerCase()})`;
    if (s.peakUtilization > 1) {
      let msg = `${name} is at ${pct(s.peakUtilization)} of what it can handle.`;
      if (n.kind === 'database' && !hasCache) msg += " Reads aren't cached yet.";
      else if (n.kind === 'database') msg += ' Even with the cache, too much reaches it; add capacity or raise the hit ratio.';
      else if (n.kind === 'server' && servers === 1) msg += ' Add a second server behind a load balancer.';
      else msg += ' Add more capacity or spread the load.';
      out.push(msg);
    } else if (s.peakUtilization > 0.8) {
      out.push(`${name} is running hot at ${pct(s.peakUtilization)}. A small spike would push it over.`);
    }
  }

  for (const n of opts.reliability ? singlePointsOfFailure(graph) : []) {
    out.push(`The ${n.plainName} (${n.realName.toLowerCase()}) is a single point of failure: if it goes down, nothing gets through.`);
  }

  if (result.summary.errorRate > 0.01) {
    out.push(`${pct(result.summary.errorRate)} of requests failed during the run.`);
  }

  for (const n of graph.nodes) {
    if (n.kind !== 'cache') continue;
    const last = result.ticks[result.ticks.length - 1]?.nodes[n.id]?.hitRatio;
    if (last !== undefined) {
      out.push(`The ${n.plainName} (${n.realName.toLowerCase()}) answers ${pct(last)} of reads by the end. It starts empty and warms up over time.`);
    }
  }

  if (!out.length) out.push('Everything ran comfortably, with room to spare for a spike.');
  return out;
}
