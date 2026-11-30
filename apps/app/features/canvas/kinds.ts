// One registry for every building kind the canvas knows. Names, routing rank and allowed roads come from a small
// static copy of the engine's NODE_KINDS (registryData.ts, checked against the engine by a test). This file adds only what the engine does not know: where the kind's
// column sits in the City and on the Map, which block model draws it, and the stem for generated ids.
// To give a new engine kind its own look, add a VISUALS entry and a block model in features/city/SceneContents.tsx.
// Kinds with no VISUALS entry (or no engine entry) still work: a generic labelled block in a shared column.
import type { NodeKind, NodeSpec } from '@stackopolis/sim-engine';
import { KIND_DATA } from './registryData';

/** Which block model draws the kind. 'generic' is a plain labelled block. */
export type ModelKey = 'plaza' | 'gate' | 'kitchen' | 'shelf' | 'storeroom' | 'generic';

export interface KindDef {
  kind: string;
  /** City-metaphor name first, then the real term (from the engine). */
  plain: string;
  real: string;
  /** Engine rank. A road may only run to a higher rank, and only where the engine routes (see canRoad). */
  tier: number;
  /** Buildings of kinds that share a column id stack in one column. */
  column: string;
  /** City x of the column (ground plane), Map x and Map y of the column centre (0..100). */
  cityX: number;
  mapX: number;
  mapY: number;
  model: ModelKey;
  /** Stem for auto-generated node ids, e.g. "server" gives "kitchen-2". */
  idStem: string;
}

interface Visual {
  column: string;
  cityX: number;
  mapX: number;
  mapY: number;
  model: ModelKey;
  idStem: string;
}

const v = (column: string, cityX: number, mapX: number, mapY: number, model: ModelKey, idStem: string): Visual => ({ column, cityX, mapX, mapY, model, idStem });

/** Look and place per kind. The cache sits above the main line on the Map so misses read as a detour. */
const VISUALS: Partial<Record<NodeKind, Visual>> = {
  client: v('client', -14, 10, 50, 'plaza', 'customers'),
  loadBalancer: v('loadBalancer', -9, 29, 50, 'gate', 'gate'),
  server: v('server', -2.5, 50, 50, 'kitchen', 'kitchen'),
  cache: v('cache', 4.2, 71, 25, 'shelf', 'shelf'),
  database: v('database', 12, 90, 50, 'storeroom', 'storeroom'),
  // Engine kinds without their own block model yet: generic blocks, stacked in the column nearest their job.
  cdn: v('loadBalancer', -9, 29, 50, 'generic', 'kiosk'),
  rateLimiter: v('loadBalancer', -9, 29, 50, 'generic', 'turnstile'),
  queue: v('cache', 4.2, 71, 25, 'generic', 'rail'),
  worker: v('cache', 4.2, 71, 25, 'generic', 'cook'),
  shard: v('database', 12, 90, 50, 'generic', 'wing'),
  readReplica: v('database', 12, 90, 50, 'generic', 'library'),
  objectStore: v('database', 12, 90, 50, 'generic', 'warehouse'),
  searchIndex: v('database', 12, 90, 50, 'generic', 'catalog'),
};

const OTHER: Visual = v('other', 4.2, 71, 25, 'generic', 'block');

const engineInfo = (kind: string) => (KIND_DATA as Record<string, (typeof KIND_DATA)[NodeKind] | undefined>)[kind];

/** The entry for a kind. Kinds the engine does not know get a generic one. */
export function kindDef(kind: string): KindDef {
  const info = engineInfo(kind);
  const vis = VISUALS[kind as NodeKind] ?? { ...OTHER, idStem: kind.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'block' };
  return { kind, plain: info?.plainName ?? kind, real: info?.realName ?? kind, tier: info?.rank ?? 99, ...vis };
}

/** Kinds shown as a column even when empty, in routing order. */
export const KNOWN_KINDS: string[] = (Object.keys(KIND_DATA) as NodeKind[]).sort((a, b) => KIND_DATA[a].rank - KIND_DATA[b].rank);

/** Plain name and real term by kind. Use kindDef() for kinds that may not be registered. */
export const KIND_REGISTRY: Record<string, KindDef> = Object.fromEntries(KNOWN_KINDS.map((k) => [k, kindDef(k)]));

export function newNodeSpec(kind: string, id: string, plainName?: string): NodeSpec {
  const d = kindDef(kind);
  return { id, kind: kind as NodeSpec['kind'], plainName: plainName ?? d.plain, realName: d.real };
}

/** Can a road run from this kind to that kind? Exactly when the engine routes traffic along it. */
export function canRoad(from: string, to: string): boolean {
  const a = engineInfo(from);
  return a !== undefined && engineInfo(to) !== undefined && a.allowedTargets.includes(to as NodeKind);
}
