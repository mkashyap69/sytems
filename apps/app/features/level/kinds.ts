import type { NodeKind, NodeSpec } from '@stackopolis/sim-engine';

/** Plain name first, then the real term. */
export const KIND_INFO: Record<NodeKind, { plain: string; real: string }> = {
  client: { plain: 'Customers', real: 'Clients' },
  loadBalancer: { plain: 'Host gate', real: 'Load balancer' },
  server: { plain: 'Kitchen', real: 'App server' },
  cache: { plain: 'Ready shelf', real: 'Cache' },
  database: { plain: 'Storeroom', real: 'Database' },
};

export function newNodeSpec(kind: NodeKind, id: string): NodeSpec {
  const info = KIND_INFO[kind];
  return { id, kind, plainName: info.plain, realName: info.real };
}
