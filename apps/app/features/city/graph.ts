// Hard-coded Rush Hour district graph for the Phase 0 spike.
// The real sim engine will replace this. Do not import packages/sim-engine here.

export type NodeId = 'users' | 'gate' | 'kitchen' | 'shelf' | 'store';
export type RequestKind = 'read' | 'write' | 'miss';

export const COLORS = {
  read: '#E8473B',
  write: '#2563EB',
  queue: '#16A34A',
  copy: '#7C3AED',
  alert: '#F5B700',
} as const;

export interface CityNode {
  id: NodeId;
  /** Plain-word name first, real term in `term`. */
  label: string;
  term: string;
  /** Position on the 3D ground plane (x, z). */
  x: number;
  z: number;
  /** Position on the 2D map (0..100). */
  mx: number;
  my: number;
}

export const NODES: Record<NodeId, CityNode> = {
  users: { id: 'users', label: 'Users', term: 'clients', x: -14, z: 0, mx: 8, my: 50 },
  gate: { id: 'gate', label: 'Host gate', term: 'load balancer', x: -9, z: 0, mx: 28, my: 50 },
  kitchen: { id: 'kitchen', label: 'Kitchen', term: 'app servers', x: -2.5, z: 0, mx: 50, my: 50 },
  shelf: { id: 'shelf', label: 'Ready shelf', term: 'cache', x: 4.2, z: 0, mx: 72, my: 25 },
  store: { id: 'store', label: 'Storeroom', term: 'database', x: 12, z: 0, mx: 92, my: 50 },
};

export interface CityEdge {
  from: NodeId;
  to: NodeId;
  kind: RequestKind;
}

export const EDGES: CityEdge[] = [
  { from: 'users', to: 'gate', kind: 'read' },
  { from: 'gate', to: 'kitchen', kind: 'read' },
  { from: 'kitchen', to: 'shelf', kind: 'read' },
  { from: 'shelf', to: 'store', kind: 'miss' },
  { from: 'users', to: 'gate', kind: 'write' },
  { from: 'gate', to: 'kitchen', kind: 'write' },
  { from: 'kitchen', to: 'store', kind: 'write' },
];

/** Node paths a request follows. Reads end at the shelf, writes end at the storeroom. */
export const ROUTES: Record<'read' | 'write', NodeId[]> = {
  read: ['users', 'gate', 'kitchen', 'shelf'],
  write: ['users', 'gate', 'kitchen', 'store'],
};

/** Lane offset (z) so read and write roads run side by side in 3D. */
export const LANE_Z: Record<'read' | 'write', number> = { read: -2.6, write: 2.6 };
