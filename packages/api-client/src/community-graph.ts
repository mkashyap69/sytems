/** A design graph as the server stores it. Same shape as the sim-engine Graph; kept structural so this package stays free of it. */
export interface Graph {
  nodes: Record<string, unknown>[];
  edges: { from: string; to: string }[];
}
