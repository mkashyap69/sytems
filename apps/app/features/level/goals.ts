// Pure: turns engine goal results into plain-words lines for the result panel.
import type { GoalResult } from '@stackopolis/sim-engine';

const KIND_PLAIN: Record<string, string> = {
  client: 'the crowd',
  loadBalancer: 'a host gate (load balancer)',
  server: 'a kitchen (app server)',
  cache: 'a ready shelf (cache)',
  database: 'the storeroom (database)',
};
/** Registered kinds read "a ready shelf (cache)"; others read as "a <kind> building" (kept registry-free so it stays out of the Home bundle). */
const kindPlain = (k: string): string => KIND_PLAIN[k] ?? `a ${k} building`;

export interface GoalLine {
  label: string;
  actual: string;
  passed: boolean;
}

const ms = (n: number) => `${Math.round(n)} ms`;
const pct = (n: number) => `${Number((n * 100).toFixed(n < 0.1 ? 1 : 0))}%`;

export function describeGoal(r: GoalResult): GoalLine {
  const g = r.goal;
  const base = { passed: r.passed };
  switch (g.type) {
    case 'p99LatencyMs':
      return { ...base, label: `Slowest 1 in 100 orders (p99 latency) under ${g.max} ms`, actual: ms(Number(r.actual)) };
    case 'errorRate':
      return { ...base, label: `Failed orders (error rate) under ${pct(g.max)}`, actual: pct(Number(r.actual)) };
    case 'readPathIncludes':
      return { ...base, label: `Reads pass through ${kindPlain(g.kind)}`, actual: r.passed ? 'yes' : 'no' };
    case 'noSinglePointOfFailure':
      return { ...base, label: 'No single building can stop the whole town', actual: r.passed ? 'none found' : `${r.actual} found` };
    case 'survives':
      return { ...base, label: `Keeps working through a ${g.eventType}`, actual: `peak errors ${pct(Number(r.actual))}` };
    case 'budget':
      return { ...base, label: `Monthly cost under ${g.maxCost}`, actual: String(Math.round(Number(r.actual))) };
    case 'monthlyCost':
      return { ...base, label: `Monthly cost under ${g.max}`, actual: String(Math.round(Number(r.actual))) };
    case 'queueLagSec':
      return { ...base, label: `Queued work catches up within ${g.max} s (queue lag)`, actual: `${Number(r.actual).toFixed(1)} s` };
    case 'staleReadRate':
      return { ...base, label: `Old data shown (stale reads) under ${pct(g.max)}`, actual: pct(Number(r.actual)) };
    case 'availability':
      return { ...base, label: `Up at least ${pct(g.min)} of the time (availability)`, actual: pct(Number(r.actual)) };
    default:
      // Goal types added to the engine later read as their name until they get plain wording here.
      return { ...base, label: String((g as { type: string }).type), actual: String(r.actual) };
  }
}
