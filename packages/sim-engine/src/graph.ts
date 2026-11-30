import { NODE_KINDS, nodeCost } from './registry';
import type { Graph, GraphNode, NodeKind } from './types';

export const KIND_RANK = Object.fromEntries(
  Object.values(NODE_KINDS).map((i) => [i.kind, i.rank]),
) as Record<NodeKind, number>;

export const DEFAULT_COST = Object.fromEntries(
  Object.values(NODE_KINDS).map((i) => [i.kind, i.costPerMonth]),
) as Record<NodeKind, number>;

export { nodeCost };

export const isDataKind = (k: NodeKind) => k === 'database' || k === 'shard';

function adjacency(graph: Graph): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const e of graph.edges) adj.get(e.from)?.push(e.to);
  return adj;
}

function reachable(graph: Graph, removed: string | null): Set<string> {
  const adj = adjacency(graph);
  const seen = new Set<string>();
  const stack: string[] = [];
  for (const n of graph.nodes) {
    if (n.kind === 'client' && n.id !== removed) {
      seen.add(n.id);
      stack.push(n.id);
    }
  }
  while (stack.length) {
    const id = stack.pop()!;
    for (const to of adj.get(id) ?? []) {
      if (to !== removed && !seen.has(to) && adj.has(to)) {
        seen.add(to);
        stack.push(to);
      }
    }
  }
  return seen;
}

/** True when some client can reach a node of this kind. */
export function readPathIncludes(graph: Graph, kind: NodeKind): boolean {
  const seen = reachable(graph, null);
  return graph.nodes.some((n) => n.kind === kind && seen.has(n.id));
}

/** Non-client nodes whose loss cuts every client off from the data tier. */
export function singlePointsOfFailure(graph: Graph): GraphNode[] {
  const isSink: ((k: NodeKind) => boolean) | null = graph.nodes.some((n) => isDataKind(n.kind))
    ? isDataKind
    : graph.nodes.some((n) => n.kind === 'server')
      ? (k) => k === 'server'
      : null;
  if (!isSink) return [];
  const reachesSink = (removed: string | null) => {
    const seen = reachable(graph, removed);
    return graph.nodes.some((n) => isSink(n.kind) && n.id !== removed && seen.has(n.id));
  };
  if (!reachesSink(null)) return graph.nodes.filter((n) => n.kind !== 'client');
  return graph.nodes.filter((n) => n.kind !== 'client' && !reachesSink(n.id));
}
