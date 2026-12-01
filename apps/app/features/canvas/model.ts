// The editable graph: the level's starter (locked) plus what the player added. Pure data and pure functions.
// Every edit is a command, so undo and redo are exact. The City, the Map and List mode all edit this one model.
import type { EdgeSpec as Edge, GraphSpec, NodeSpec } from '@stackopolis/sim-engine';
import { canRoad, kindDef, newNodeSpec } from './kinds';

/** Most buildings of one kind a player can have (starter ones included), so a column stays readable. */
export const MAX_PER_KIND = 6;

export type Command =
  | { type: 'addNode'; node: NodeSpec }
  | { type: 'removeNode'; node: NodeSpec; edges: Edge[] }
  | { type: 'connect'; edge: Edge }
  | { type: 'disconnect'; edge: Edge };

export interface CanvasState {
  /** The level's starting graph. Never edited. */
  readonly starter: GraphSpec;
  /** Kinds the level lets the player build. */
  readonly palette: readonly string[];
  readonly addedNodes: readonly NodeSpec[];
  readonly addedEdges: readonly Edge[];
  readonly past: readonly Command[];
  readonly future: readonly Command[];
}

export type EditResult =
  | { ok: true; state: CanvasState; id?: string }
  | { ok: false; reason: string };

export function createCanvas(starter: GraphSpec, palette: readonly string[]): CanvasState {
  return { starter, palette, addedNodes: [], addedEdges: [], past: [], future: [] };
}

/** Opens a canvas on an existing design: whatever the starter lacks becomes the player's own, editable work. */
export function createSeeded(starter: GraphSpec, palette: readonly string[], seed: GraphSpec | undefined): CanvasState {
  const base = createCanvas(starter, palette);
  if (!seed) return base;
  const ids = new Set(starter.nodes.map((n) => n.id));
  const addedNodes = seed.nodes.filter((n) => !ids.has(n.id));
  const known = new Set([...ids, ...addedNodes.map((n) => n.id)]);
  const addedEdges = seed.edges.filter((e) => known.has(e.from) && known.has(e.to) && !starter.edges.some((o) => same(o, e)));
  return { ...base, addedNodes, addedEdges };
}

/** The whole graph the engine will run. */
export function graphOf(s: CanvasState): GraphSpec {
  return { nodes: [...s.starter.nodes, ...s.addedNodes], edges: [...s.starter.edges, ...s.addedEdges] };
}

const same = (a: Edge, b: Edge) => a.from === b.from && a.to === b.to;
export const isStarterNode = (s: CanvasState, id: string) => s.starter.nodes.some((n) => n.id === id);
export const isStarterEdge = (s: CanvasState, e: Edge) => s.starter.edges.some((o) => same(o, e));
export const isAddedNode = (s: CanvasState, id: string) => s.addedNodes.some((n) => n.id === id);
export const isAddedEdge = (s: CanvasState, e: Edge) => s.addedEdges.some((o) => same(o, e));
export const nodeById = (s: CanvasState, id: string): NodeSpec | undefined => graphOf(s).nodes.find((n) => n.id === id);

export const canUndo = (s: CanvasState) => s.past.length > 0;
export const canRedo = (s: CanvasState) => s.future.length > 0;
export const hasAdditions = (s: CanvasState) => s.addedNodes.length > 0 || s.addedEdges.length > 0;

/** Next free name and id for a kind: "Kitchen" if none yet, then "Kitchen 2", "Kitchen 3" ... */
export function nextNaming(s: CanvasState, kind: string): { id: string; plainName: string } {
  const g = graphOf(s);
  const def = kindDef(kind);
  const names = new Set(g.nodes.map((n) => n.plainName));
  const ids = new Set(g.nodes.map((n) => n.id));
  let n = g.nodes.filter((x) => x.kind === kind).length + 1;
  let plainName = n === 1 ? def.plain : `${def.plain} ${n}`;
  while (names.has(plainName)) plainName = `${def.plain} ${++n}`;
  let id = n === 1 ? def.idStem : `${def.idStem}-${n}`;
  while (ids.has(id)) id = `${def.idStem}-${++n}`;
  return { id, plainName };
}

function push(s: CanvasState, cmd: Command, next: Pick<CanvasState, 'addedNodes' | 'addedEdges'>): CanvasState {
  return { ...s, ...next, past: [...s.past, cmd], future: [] };
}

export function addNode(s: CanvasState, kind: string): EditResult {
  const def = kindDef(kind);
  if (!s.palette.includes(kind)) return { ok: false, reason: `The ${def.plain} (${def.real.toLowerCase()}) is not in this level's toolbox.` };
  if (graphOf(s).nodes.filter((n) => n.kind === kind).length >= MAX_PER_KIND) {
    return { ok: false, reason: `That is plenty of ${def.plain} buildings (${MAX_PER_KIND}). Take one away before adding another.` };
  }
  const { id, plainName } = nextNaming(s, kind);
  const node = newNodeSpec(kind, id, plainName);
  return { ok: true, id, state: push(s, { type: 'addNode', node }, { addedNodes: [...s.addedNodes, node], addedEdges: s.addedEdges }) };
}

export function removeNode(s: CanvasState, id: string): EditResult {
  const node = nodeById(s, id);
  if (!node) return { ok: false, reason: 'That building is not in town.' };
  if (isStarterNode(s, id)) return { ok: false, reason: `The ${node.plainName} came with the level and stays. You can remove buildings you added.` };
  const edges = s.addedEdges.filter((e) => e.from === id || e.to === id);
  return {
    ok: true,
    id,
    state: push(s, { type: 'removeNode', node, edges }, {
      addedNodes: s.addedNodes.filter((n) => n.id !== id),
      addedEdges: s.addedEdges.filter((e) => e.from !== id && e.to !== id),
    }),
  };
}

/** Why a road from `from` to `to` is not allowed, in plain words, or null when it is fine. */
export function whyNotConnect(s: CanvasState, from: string, to: string): string | null {
  const a = nodeById(s, from);
  const b = nodeById(s, to);
  if (!a || !b) return 'Pick two buildings that are in town.';
  if (from === to) return `A road needs two different buildings. ${a.plainName} cannot connect to itself.`;
  const g = graphOf(s);
  if (g.edges.some((e) => same(e, { from, to }))) return `${a.plainName} already has a road to ${b.plainName}.`;
  const ta = kindDef(a.kind).tier;
  const tb = kindDef(b.kind).tier;
  if (ta === tb) {
    return `Orders travel forward, not sideways. ${a.plainName} and ${b.plainName} are on the same step, so no road runs between them.`;
  }
  if (ta > tb) {
    return `Orders only travel forward, from the crowd toward the storeroom. A road from ${a.plainName} back to ${b.plainName} would go the wrong way. Try the other direction.`;
  }
  if (!canRoad(a.kind, b.kind)) {
    return `Orders do not go straight from the ${a.plainName} to the ${b.plainName}. Send them through the buildings in between.`;
  }
  return null;
}

export function connect(s: CanvasState, from: string, to: string): EditResult {
  const why = whyNotConnect(s, from, to);
  if (why) return { ok: false, reason: why };
  const edge = { from, to };
  return { ok: true, state: push(s, { type: 'connect', edge }, { addedNodes: s.addedNodes, addedEdges: [...s.addedEdges, edge] }) };
}

export function disconnect(s: CanvasState, from: string, to: string): EditResult {
  const edge = { from, to };
  if (isStarterEdge(s, edge)) return { ok: false, reason: 'That road came with the level and stays. You can cut roads you built.' };
  if (!isAddedEdge(s, edge)) return { ok: false, reason: 'There is no such road.' };
  return { ok: true, state: push(s, { type: 'disconnect', edge }, { addedNodes: s.addedNodes, addedEdges: s.addedEdges.filter((e) => !same(e, edge)) }) };
}

function applyCmd(s: CanvasState, c: Command, undo: boolean): Pick<CanvasState, 'addedNodes' | 'addedEdges'> {
  const { addedNodes, addedEdges } = s;
  const add = (c.type === 'addNode' || c.type === 'connect') !== undo; // true: the command's thing ends up present
  switch (c.type) {
    case 'addNode':
      return { addedNodes: add ? [...addedNodes, c.node] : addedNodes.filter((n) => n.id !== c.node.id), addedEdges };
    case 'removeNode':
      return add
        ? { addedNodes: [...addedNodes, c.node], addedEdges: [...addedEdges, ...c.edges] }
        : { addedNodes: addedNodes.filter((n) => n.id !== c.node.id), addedEdges: addedEdges.filter((e) => !c.edges.some((o) => same(o, e))) };
    case 'connect':
      return { addedNodes, addedEdges: add ? [...addedEdges, c.edge] : addedEdges.filter((e) => !same(e, c.edge)) };
    case 'disconnect':
      return { addedNodes, addedEdges: add ? [...addedEdges, c.edge] : addedEdges.filter((e) => !same(e, c.edge)) };
  }
}

/** Undo the last edit. Returns the same state when there is nothing to undo. */
export function undo(s: CanvasState): CanvasState {
  const c = s.past[s.past.length - 1];
  if (!c) return s;
  return { ...s, ...applyCmd(s, c, true), past: s.past.slice(0, -1), future: [...s.future, c] };
}

export function redo(s: CanvasState): CanvasState {
  const c = s.future[s.future.length - 1];
  if (!c) return s;
  return { ...s, ...applyCmd(s, c, false), past: [...s.past, c], future: s.future.slice(0, -1) };
}

/** Back to the starter graph. One undoable step per edit is lost, so this clears the history too. */
export function reset(s: CanvasState): CanvasState {
  return createCanvas(s.starter, s.palette);
}
