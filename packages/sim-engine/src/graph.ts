import type { Graph, GraphNode, NodeKind } from './types';

export const KIND_RANK: Record<NodeKind, number> = {
  client: 0,
  loadBalancer: 1,
  server: 2,
  cache: 3,
  database: 4,
};

export const DEFAULT_COST: Record<NodeKind, number> = {
  client: 0,
  loadBalancer: 40,
  server: 120,
  cache: 60,
  database: 200,
};

export function nodeCost(n: GraphNode): number {
  return n.costPerMonth ?? DEFAULT_COST[n.kind];
}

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
  const sinkKind: NodeKind | null = graph.nodes.some((n) => n.kind === 'database')
    ? 'database'
    : graph.nodes.some((n) => n.kind === 'server')
      ? 'server'
      : null;
  if (!sinkKind) return [];
  const reachesSink = (removed: string | null) => {
    const seen = reachable(graph, removed);
    return graph.nodes.some((n) => n.kind === sinkKind && n.id !== removed && seen.has(n.id));
  };
  if (!reachesSink(null)) return graph.nodes.filter((n) => n.kind !== 'client');
  return graph.nodes.filter((n) => n.kind !== 'client' && !reachesSink(n.id));
}
