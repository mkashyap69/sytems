import type { ConfigControl, ConfigPuzzleBeat } from "@stackopolis/content-schema";
import type { EdgeSpec, GraphSpec, NodeSpec } from "@stackopolis/sim-engine";

export type ConfigSelection = Readonly<Record<string, number>>;

export function startingSelection(controls: readonly ConfigControl[]): Record<string, number> {
  return Object.fromEntries(controls.map((c) => [c.id, c.start]));
}
export function referenceSelection(beat: Pick<ConfigPuzzleBeat, "reference">): Record<string, number> {
  return Object.fromEntries(beat.reference.map((r) => [r.control, r.value]));
}

/** The graph with the chosen values applied. Controls missing from the selection use their start value. */
export function applyConfig(graph: GraphSpec, controls: readonly ConfigControl[], selection: ConfigSelection): GraphSpec {
  const nodes: NodeSpec[] = graph.nodes.map((n) => ({ ...n, config: n.config ? { ...n.config } : undefined }));
  const edges: EdgeSpec[] = graph.edges.map((e) => ({ ...e }));
  for (const c of controls) {
    const value = selection[c.id] ?? c.start;
    const t = c.target;
    if ("node" in t) {
      const n = nodes.find((x) => x.id === t.node);
      if (!n) continue;
      if (t.setting === "capacityRps" || t.setting === "baseLatencyMs") n[t.setting] = value;
      else n.config = { ...(n.config ?? {}), [t.setting]: value };
    } else {
      const e = edges.find((x) => x.from === t.edge.from && x.to === t.edge.to);
      if (e) e[t.setting] = value;
    }
  }
  return { nodes, edges };
}
