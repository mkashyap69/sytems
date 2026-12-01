import { buildGraph, NODE_KINDS, isEdgeAllowed } from "@stackopolis/sim-engine";
import type { GraphSpec, Pip } from "@stackopolis/sim-engine";

/** Problems with a path: unknown nodes, missing edges, edges the engine ignores, not starting at a client. */
export function pathIssues(graph: GraphSpec, path: readonly string[]): string[] {
  const out: string[] = [];
  const kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]));
  for (const id of path) if (!kinds.has(id)) out.push(`unknown node "${id}"`);
  if (out.length) return out;
  if (kinds.get(path[0]!) !== "client") out.push("the path must start at a client");
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!, b = path[i + 1]!;
    if (!graph.edges.some((e) => e.from === a && e.to === b)) out.push(`no edge from "${a}" to "${b}"`);
    else if (!isEdgeAllowed(kinds.get(a)!, kinds.get(b)!)) out.push(`the engine ignores the edge ${a} -> ${b}`);
  }
  return out;
}

/**
 * Latency so far when Pip leaves each stop: node time (spec value or kind default) plus the edge delay
 * into the stop. Clients cost nothing. A cache hit would stop early; the path is what the author lists.
 */
export function pathLatencies(graph: GraphSpec, path: readonly string[]): number[] {
  const nodes = new Map(buildGraph(graph).nodes.map((n) => [n.id, n]));
  let total = 0;
  return path.map((id, i) => {
    const n = nodes.get(id);
    if (n && n.kind !== "client") total += n.baseLatencyMs ?? NODE_KINDS[n.kind].defaultBaseLatencyMs;
    if (i > 0) total += graph.edges.find((e) => e.from === path[i - 1] && e.to === id)?.latencyMs ?? 0;
    return total;
  });
}

export * from './hop';

/** Does a traced sim Pip follow the authored path? Compares the stops it visited, in order. */
export function pipFollowsPath(pip: Pip, path: readonly string[]): boolean {
  const ids = pip.hops.map((h) => h.nodeId);
  return ids.length <= path.length && ids.every((id, i) => id === path[i]);
}
/** The first delivered traced Pip from a sim run that follows the path, if any. */
export function findPip(pips: readonly Pip[], path: readonly string[]): Pip | undefined {
  return pips.find((p) => p.outcome === "delivered" && pipFollowsPath(p, path));
}
