// Small static copy of the engine's building registry (names, rank, allowed roads) that the UI needs on first paint,
// so the engine itself can load lazily (see features/engine/load.ts). registryData.test.ts fails if it drifts from
// the engine's NODE_KINDS.
import type { NodeKind } from '@stackopolis/sim-engine';

export interface KindData {
  plainName: string;
  realName: string;
  rank: number;
  allowedTargets: readonly NodeKind[];
}

export const KIND_DATA: Readonly<Record<NodeKind, KindData>> = {
  client: { plainName: 'Customers', realName: 'Clients', rank: 0, allowedTargets: ['cdn', 'rateLimiter', 'loadBalancer', 'server'] },
  cdn: { plainName: 'Street Kiosk', realName: 'CDN', rank: 1, allowedTargets: ['rateLimiter', 'loadBalancer', 'server'] },
  rateLimiter: { plainName: 'Turnstile', realName: 'Rate limiter', rank: 2, allowedTargets: ['loadBalancer', 'server'] },
  loadBalancer: { plainName: 'Host gate', realName: 'Load balancer', rank: 3, allowedTargets: ['rateLimiter', 'server'] },
  server: { plainName: 'Kitchen', realName: 'App server', rank: 4, allowedTargets: ['queue', 'cache', 'database', 'shard', 'objectStore', 'searchIndex'] },
  queue: { plainName: 'Ticket Rail', realName: 'Queue', rank: 5, allowedTargets: ['worker'] },
  worker: { plainName: 'Line Cook', realName: 'Worker', rank: 6, allowedTargets: ['database', 'shard', 'objectStore', 'searchIndex'] },
  cache: { plainName: 'Ready shelf', realName: 'Cache', rank: 7, allowedTargets: ['database', 'shard'] },
  shard: { plainName: 'Storeroom Wing', realName: 'Database shard', rank: 8, allowedTargets: ['readReplica'] },
  database: { plainName: 'Storeroom', realName: 'Database', rank: 8, allowedTargets: ['readReplica'] },
  readReplica: { plainName: 'Branch Library', realName: 'Read replica', rank: 9, allowedTargets: [] },
  objectStore: { plainName: 'Warehouse', realName: 'Object storage', rank: 9, allowedTargets: [] },
  searchIndex: { plainName: 'Card Catalog', realName: 'Search index', rank: 9, allowedTargets: [] },
};
