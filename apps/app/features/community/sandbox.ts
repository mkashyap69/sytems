// Sandbox and Blueprint Gallery, the pure parts: the free-build starter, the four test scenarios, running a design,
// and turning a run into what the gallery stores. No React. The engine arrives as an argument (or as types only), so
// this file stays out of the first-paint bundle.
import type { BlueprintSimSummary, BlueprintSummary, SaveBlueprintRequest, SharedBlueprint } from '@stackopolis/api-client';
import type { Evaluation, Goal, Graph, GraphSpec, NodeSpec, Scenario, ScenarioEvent, SimResult } from '@stackopolis/sim-engine';
import { KNOWN_KINDS } from '../canvas/kinds';
import type { Engine } from '../engine/load';
import { plural } from './social';

export type ScenarioId = 'steady' | 'spike' | 'crash' | 'zone';

export interface ScenarioChoice {
  id: ScenarioId;
  label: string;
  /** One plain sentence: what the test does to the town. */
  blurb: string;
}

export const SCENARIOS: readonly ScenarioChoice[] = [
  { id: 'steady', label: 'Steady day', blurb: 'A calm, even stream of orders all day.' },
  { id: 'spike', label: 'Lunch spike', blurb: 'Orders triple for a few seconds in the middle (a traffic spike).' },
  { id: 'crash', label: 'Kitchen crash', blurb: 'One kitchen (app server) stops working for a while (a crash).' },
  { id: 'zone', label: 'Zone outage', blurb: 'A whole zone goes dark. Buildings are spread over zone a and zone b, so a spare in the other zone can cover (an availability zone outage).' },
];

export const scenarioChoice = (id: ScenarioId): ScenarioChoice => SCENARIOS.find((s) => s.id === id)!;

const BASE = { durationSec: 24, readRps: 300, writeRps: 30 };

/** The crash target: the first kitchen, else the first building that is not the crowd. */
export function crashTarget(graph: Pick<Graph, 'nodes'>): string | undefined {
  const nodes = graph.nodes as readonly { id: string; kind: string }[];
  return (nodes.find((n) => n.kind === 'server') ?? nodes.find((n) => n.kind !== 'client'))?.id;
}

export function scenarioFor(id: ScenarioId, graph: Pick<Graph, 'nodes'>): Scenario {
  const events: ScenarioEvent[] = [];
  if (id === 'crash') {
    const target = crashTarget(graph);
    if (target) events.push({ atSec: 8, type: 'crash', target }, { atSec: 16, type: 'recover', target });
  }
  if (id === 'zone') events.push({ atSec: 8, type: 'zoneOutage', zone: 'a', durationSec: 8 });
  return {
    durationSec: BASE.durationSec,
    traffic: {
      readRps: BASE.readRps,
      writeRps: BASE.writeRps,
      curve: id === 'spike' ? 'spike' : 'steady',
      ...(id === 'spike' ? { spike: { atSec: 8, durationSec: 8, multiplier: 3 } } : {}),
    },
    events,
  };
}

/** Buildings that live in a zone (the rest, such as the crowd and the front gates, are not tied to one). */
const ZONED = new Set(['server', 'queue', 'worker', 'cache', 'database', 'shard', 'readReplica', 'objectStore', 'searchIndex']);

/** Spreads buildings of the same kind over zone a and zone b in turn, so a zone outage has something to teach. Keeps zones already set. */
export function spreadZones(graph: Graph): Graph {
  const seen = new Map<string, number>();
  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      if (!ZONED.has(n.kind) || n.zone) return n;
      const i = seen.get(n.kind) ?? 0;
      seen.set(n.kind, i + 1);
      return { ...n, zone: i % 2 === 0 ? 'a' : 'b' };
    }),
  };
}

export const SANDBOX_GOALS: Goal[] = [
  { type: 'p99LatencyMs', max: 250 },
  { type: 'errorRate', max: 0.02 },
];
export const SANDBOX_SEED = 11;

/** The free-build start: just the crowd. Everything else is yours to place. */
export const SANDBOX_STARTER: GraphSpec = {
  nodes: [{ id: 'client', kind: 'client', plainName: 'Customers', realName: 'Clients' }],
  edges: [],
};
/** Every building kind the engine knows, except the crowd that is already there, in routing order. */
export const SANDBOX_PALETTE: readonly string[] = KNOWN_KINDS.filter((k) => k !== 'client');

export interface SandboxRun {
  graph: Graph;
  result: SimResult;
  evaluation: Evaluation;
  lines: string[];
}

export function runSandbox(engine: Engine, spec: GraphSpec, id: ScenarioId): SandboxRun {
  const graph = spreadZones(engine.buildGraph(spec));
  const result = engine.simulate(graph, scenarioFor(id, graph), { seed: SANDBOX_SEED });
  const evaluation = engine.evaluate(graph, result, SANDBOX_GOALS);
  return { graph, result, evaluation, lines: engine.explain(graph, result) };
}

export function simSummaryOf(run: Pick<SandboxRun, 'result' | 'evaluation'>): BlueprintSimSummary {
  const s = run.result.summary;
  return { passed: run.evaluation.passed, stars: run.evaluation.stars, costPerMonth: s.costPerMonth, p99Ms: s.p99Ms, errorRate: s.errorRate };
}

export const MAX_TITLE = 80;

export function defaultTitle(id: ScenarioId, existing: number): string {
  return `Sandbox design ${existing + 1} (${scenarioChoice(id).label.toLowerCase()})`;
}

/** What POST /blueprints takes for a sandbox design. */
export function sandboxSave(title: string, run: SandboxRun): SaveBlueprintRequest {
  return { title: title.trim(), origin: 'sandbox', graph: run.graph as unknown as SaveBlueprintRequest['graph'], simSummary: simSummaryOf(run) };
}

/** What POST /blueprints takes for the design a player just built in a level. */
export function levelSave(title: string, levelId: string, run: SandboxRun | Pick<SandboxRun, 'graph' | 'result' | 'evaluation'>): SaveBlueprintRequest {
  return { title: title.trim(), origin: 'level', levelId, graph: run.graph as unknown as SaveBlueprintRequest['graph'], simSummary: simSummaryOf(run) };
}

// ---- opening a stored design on the canvas ----

const CONFIG_KEYS = ['hitRatioTarget', 'warmupTauSec', 'cacheableShare', 'limitRps', 'mode', 'maxDepth', 'replicationLagMs', 'skew', 'share'] as const;
const KNOWN = new Set<string>(KNOWN_KINDS);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** A stored graph back into the canvas's editable shape. Nodes or roads that do not make sense are dropped, never trusted. */
export function graphToSpec(graph: { nodes: unknown[]; edges: unknown[] }): GraphSpec {
  const nodes: NodeSpec[] = [];
  for (const raw of graph.nodes) {
    if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.kind !== 'string' || !KNOWN.has(raw.kind)) continue;
    const config: Record<string, unknown> = {};
    for (const k of CONFIG_KEYS) if (raw[k] !== undefined) config[k] = raw[k];
    nodes.push({
      id: raw.id,
      kind: raw.kind as NodeSpec['kind'],
      plainName: typeof raw.plainName === 'string' ? raw.plainName : raw.kind,
      realName: typeof raw.realName === 'string' ? raw.realName : raw.kind,
      ...(typeof raw.zone === 'string' ? { zone: raw.zone } : {}),
      ...(typeof raw.region === 'string' ? { region: raw.region } : {}),
      ...(num(raw.capacityRps) !== undefined ? { capacityRps: num(raw.capacityRps) } : {}),
      ...(num(raw.baseLatencyMs) !== undefined ? { baseLatencyMs: num(raw.baseLatencyMs) } : {}),
      ...(num(raw.costPerMonth) !== undefined ? { costPerMonth: num(raw.costPerMonth) } : {}),
      ...(Object.keys(config).length ? { config: config as NodeSpec['config'] } : {}),
    });
  }
  const ids = new Set(nodes.map((n) => n.id));
  const edges = graph.edges.flatMap((raw) => {
    if (!isObj(raw) || typeof raw.from !== 'string' || typeof raw.to !== 'string' || !ids.has(raw.from) || !ids.has(raw.to)) return [];
    return [
      {
        from: raw.from,
        to: raw.to,
        ...(num(raw.latencyMs) !== undefined ? { latencyMs: num(raw.latencyMs) } : {}),
        ...(num(raw.timeoutMs) !== undefined ? { timeoutMs: num(raw.timeoutMs) } : {}),
        ...(num(raw.retries) !== undefined ? { retries: num(raw.retries) } : {}),
        ...(raw.circuitBreaker ? { circuitBreaker: raw.circuitBreaker as true | { errorThreshold?: number; openSec?: number } } : {}),
      },
    ];
  });
  return { nodes, edges };
}

/** The locked starter for an opened design: its first crowd (so the id matches its roads), or the plain sandbox crowd. */
export function starterFor(spec: GraphSpec): GraphSpec {
  const crowd = spec.nodes.find((n) => n.kind === 'client');
  return crowd ? { nodes: [crowd], edges: [] } : SANDBOX_STARTER;
}

/** The design with a crowd in it, so it can run. */
export function withCrowd(spec: GraphSpec): GraphSpec {
  return spec.nodes.some((n) => n.kind === 'client') ? spec : { nodes: [...SANDBOX_STARTER.nodes, ...spec.nodes], edges: spec.edges };
}

// ---- gallery cards ----

export interface DesignCard {
  id: string;
  title: string;
  /** Where it came from, in words. */
  origin: string;
  stats: string | null;
  shared: boolean;
  /** Plain status line about sharing and moderation. */
  status: string;
  remixedFrom: string | null;
}

export function designStats(s: BlueprintSimSummary | null | undefined): string | null {
  if (!s) return null;
  const parts: string[] = [];
  if (typeof s.stars === 'number') parts.push(`${s.stars} of 3 stars`);
  if (typeof s.costPerMonth === 'number') parts.push(`${Math.round(s.costPerMonth)} per month`);
  if (typeof s.p99Ms === 'number') parts.push(`slowest orders ${Math.round(s.p99Ms)} ms`);
  return parts.length ? parts.join(', ') : null;
}

export function designCard(b: BlueprintSummary, levelTitle?: (id: string) => string | undefined): DesignCard {
  const level = b.levelId ? (levelTitle?.(b.levelId) ?? b.levelId) : null;
  return {
    id: b.id,
    title: b.title,
    origin: b.origin === 'sandbox' ? 'Sandbox design' : `Built in the level: ${level ?? 'a level'}`,
    stats: designStats(b.simSummary),
    shared: b.shared,
    status: b.hidden
      ? 'Hidden while a moderator looks at it. Only you can see it.'
      : b.shared
        ? 'Shared. Anyone with the link can open it.'
        : 'Private. Only you can see it.',
    remixedFrom: b.remixedFrom,
  };
}

/** The full link people can open (works signed out). `origin` is the web address of the app. */
export function shareLink(sharePath: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}${sharePath.startsWith('/') ? '' : '/'}${sharePath}`;
}

/** The public view of a shared design: the same words as a card, plus the author. */
export function sharedSummary(s: SharedBlueprint): { title: string; byline: string; stats: string | null; counts: string } {
  const kinds = new Map<string, number>();
  for (const n of s.graph.nodes) {
    const kind = typeof n.kind === 'string' ? n.kind : 'building';
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  return {
    title: s.title,
    byline: s.remixedFrom ? `By ${s.authorName}, remixed from ${s.remixedFrom}` : `By ${s.authorName}`,
    stats: designStats(s.simSummary),
    counts: `${plural(s.graph.nodes.length, 'building')} and ${plural(s.graph.edges.length, 'road')}`,
  };
}
