// "What is the town still missing?" Checks the current graph against the level's goals without simulating and
// without naming the answer: it says what is not true yet (no road to the storeroom, one kitchen can stop the town),
// never which building to add or where.
import type { GoalSpec, GraphSpec, NodeKind } from '@stackopolis/sim-engine';
import type { Engine } from '../engine/load';
import { kindDef } from './kinds';

export interface ScenarioEvents {
  events?: readonly { atSec: number; type: string; target?: string | undefined }[];
}

/** Needs the loaded engine (see useEngine). */
export function missingForGoals(engine: Engine, spec: GraphSpec, goals: readonly GoalSpec[], scenario?: ScenarioEvents): string[] {
  const { buildGraph, readPathIncludes, singlePointsOfFailure, toSimGoal } = engine;
  const out: string[] = [];
  const graph = buildGraph(spec);
  const nameOf = (id: string) => spec.nodes.find((n) => n.id === id)?.plainName ?? id;

  // Buildings that no road touches are never a good sign.
  const touched = new Set(spec.edges.flatMap((e) => [e.from, e.to]));
  for (const n of spec.nodes) {
    if (n.kind !== 'client' && !touched.has(n.id)) out.push(`The ${n.plainName} has no roads yet, so no order reaches it.`);
  }

  for (const raw of goals) {
    const g = toSimGoal(raw);
    if (!g) continue;
    if (g.type === 'readPathIncludes' && !readPathIncludes(graph, g.kind as NodeKind)) {
      const d = kindDef(g.kind);
      out.push(`Orders that read do not pass through a ${d.plain} (${d.real.toLowerCase()}) yet.`);
    }
    if (g.type === 'noSinglePointOfFailure') {
      const spofs = singlePointsOfFailure(graph);
      if (spofs.length) out.push(`If the ${spofs[0]!.plainName} stops, the whole town stops. Something else should be able to take over.`);
    }
    if (g.type === 'survives') {
      const hit = (scenario?.events ?? []).find((e) => e.type === g.eventType);
      if (hit?.target) {
        const target = spec.nodes.find((n) => n.id === hit.target);
        if (target && singlePointsOfFailure(graph).some((n) => n.id === target.id)) {
          out.push(`The ${nameOf(hit.target)} is about to have trouble, and nothing can cover for it yet.`);
        }
      }
    }
  }
  return [...new Set(out)];
}
