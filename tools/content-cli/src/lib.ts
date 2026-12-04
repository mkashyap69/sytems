import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { parse } from "yaml";
import {
  ContentFileSchema,
  type BuildBeat, type ConfigPuzzleBeat, type ContentFile, type ContentKind, type FollowPipBeat, type Gate, type SpotTheFlawBeat,
} from "@stackopolis/content-schema";
import { applyConfig, pathIssues, pathLatencies, referenceSelection, startingSelection } from "@stackopolis/dojo";
import { buildGraph, buildScenario, evaluate, readPathIncludes, simulate, singlePointsOfFailure, toSimGoal, validateEdges } from "@stackopolis/sim-engine";
import type { Goal } from "@stackopolis/sim-engine";

export interface LoadedFile {
  path: string; // relative to content dir
  data: ContentFile;
}
export interface Report {
  files: LoadedFile[];
  errors: string[];
  fileCount: number;
}

export function findRepoRoot(start: string): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("pnpm-workspace.yaml not found above " + start);
    dir = parent;
  }
}

/** `skip` names directories to leave out at the top level (the base content leaves out `locales`, which holds per-locale bundles). */
function walk(dir: string, out: string[] = [], skip: readonly string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!skip.includes(name)) walk(full, out);
    }
    else if (name.endsWith(".yaml")) out.push(full);
  }
  return out;
}

/** The seed the app's build beat simulates with (apps/app/features/level/beats/Build.tsx SEED). Keep in step. */
const APP_BUILD_SEED = 7;

/**
 * Scenario sanity (docs/04 section 5.2): the starter graph must fail at least one goal,
 * and starter plus reference solution must pass every goal in the engine.
 */
export function checkBuildBeat(beat: BuildBeat): string[] {
  const errors: string[] = [];
  const goals: Goal[] = [];
  beat.goals.forEach((g, i) => {
    const sg = toSimGoal(g as Record<string, unknown>);
    if (sg) goals.push(sg);
    else errors.push(`goals.${i} is not a goal the engine can check`);
  });
  beat.goals.forEach((g, i) => {
    const sg = toSimGoal(g as Record<string, unknown>);
    if (sg?.type === "survives" && !beat.scenario?.events?.some((e) => e.type === sg.eventType))
      errors.push(`goals.${i} survives "${sg.eventType}" but scenario has no matching event`);
  });
  if (errors.length) return errors;

  // Connections the engine would ignore are authoring mistakes: say so in plain words.
  const allNodes = [...beat.starter.nodes, ...beat.solution.nodes];
  const allEdges = [...beat.starter.edges, ...beat.solution.edges];
  for (const issue of validateEdges(buildGraph({ nodes: allNodes, edges: allEdges })))
    errors.push(`edge ${issue.from} -> ${issue.to}: ${issue.message}`);
  // Events must point at things that exist in the finished design.
  const kinds = new Map(allNodes.map((n) => [n.id, n.kind]));
  beat.scenario?.events?.forEach((ev, i) => {
    if (ev.type === "hotKey" && ev.target !== undefined && kinds.get(ev.target) !== "shard")
      errors.push(`scenario.events.${i} hotKey needs a shard target, "${ev.target}" is a ${kinds.get(ev.target)}`);
  });

  const scenario = buildScenario(beat.scenario);
  const run = (spec: { nodes: BuildBeat["starter"]["nodes"]; edges: BuildBeat["starter"]["edges"] }) => {
    const graph = buildGraph(spec);
    return evaluate(graph, simulate(graph, scenario, { seed: APP_BUILD_SEED }), goals);
  };
  const starter = run(beat.starter);
  if (starter.passed) errors.push("starter graph already passes every goal; the level is trivially solved");
  // The player cannot tune a building: the app adds each solution kind with its defaults (id and names only), so any
  // config or capacity written on a solution node is not what the player gets. Validate what the player can build.
  const asBuilt = beat.solution.nodes.map((n) => ({ id: n.id, kind: n.kind, plainName: n.plainName, realName: n.realName }));
  const solved = run({
    nodes: [...beat.starter.nodes, ...asBuilt],
    edges: [...beat.starter.edges, ...beat.solution.edges],
  });
  if (!solved.passed) {
    const failed = solved.results.filter((r) => !r.passed).map((r) => JSON.stringify(r.goal));
    errors.push(`reference solution fails goals: ${failed.join(", ")}`);
  }
  return errors;
}

/** Shared engine run: the starter must fail a goal, the finished design must pass all. */
function engineGoals(beat: Pick<ConfigPuzzleBeat, "goals" | "scenario">): { goals: Goal[]; errors: string[] } {
  const goals: Goal[] = [];
  const errors: string[] = [];
  beat.goals.forEach((g, i) => {
    const sg = toSimGoal(g as Record<string, unknown>);
    if (sg) goals.push(sg);
    else errors.push(`goals.${i} is not a goal the engine can check`);
    if (sg?.type === "survives" && !beat.scenario?.events?.some((e) => e.type === sg.eventType))
      errors.push(`goals.${i} survives "${sg.eventType}" but scenario has no matching event`);
  });
  return { goals, errors };
}

/** Config puzzle: the starting settings must fail a goal and the reference settings must pass them all. */
export function checkConfigPuzzle(beat: ConfigPuzzleBeat): string[] {
  const { goals, errors } = engineGoals(beat);
  if (errors.length) return errors;
  for (const issue of validateEdges(buildGraph(beat.graph))) errors.push(`edge ${issue.from} -> ${issue.to}: ${issue.message}`);
  if (errors.length) return errors;
  const scenario = buildScenario(beat.scenario);
  const run = (sel: Record<string, number>) => {
    const graph = buildGraph(applyConfig(beat.graph, beat.controls, sel));
    return evaluate(graph, simulate(graph, scenario, { seed: 1 }), goals);
  };
  if (run(startingSelection(beat.controls)).passed) errors.push("starting settings already pass every goal; nothing to solve");
  const solved = run(referenceSelection(beat));
  if (!solved.passed)
    errors.push(`reference settings fail goals: ${solved.results.filter((r) => !r.passed).map((r) => JSON.stringify(r.goal)).join(", ")}`);
  return errors;
}

/** Follow Pip: the path must be one the engine follows, and the final latency must be close to the engine's own sum. */
export function checkFollowPip(beat: FollowPipBeat): string[] {
  const errors = pathIssues(beat.graph, beat.path);
  if (errors.length) return errors;
  const lat = pathLatencies(beat.graph, beat.path);
  beat.hops.forEach((h, i) => {
    const want = lat[i]!;
    if (Math.abs(h.latencySoFarMs - want) > Math.max(3, want * 0.3))
      errors.push(`hops.${i}.latencySoFarMs is ${h.latencySoFarMs} but the graph adds up to about ${Math.round(want)} ms`);
  });
  return errors;
}

/** Spot the flaw: structural claims the engine can confirm. */
export function checkSpotTheFlaw(beat: SpotTheFlawBeat): string[] {
  const errors: string[] = [];
  if (!beat.graph) return errors;
  const graph = buildGraph(beat.graph);
  const spof = new Set(singlePointsOfFailure(graph).map((n) => n.id));
  beat.flaws.forEach((f, i) => {
    if (f.kind === "singlePointOfFailure" && "node" in f.target && !spof.has(f.target.node))
      errors.push(`flaws.${i} says "${f.target.node}" is a single point of failure but the engine finds it is not`);
    if (f.kind === "noCache" && readPathIncludes(graph, "cache"))
      errors.push(`flaws.${i} says there is no cache but a cache is on the read path`);
  });
  beat.decoys.forEach((d, i) => {
    if ("node" in d.target && spof.has(d.target.node)) errors.push(`decoys.${i} points at "${d.target.node}", which is a single point of failure`);
  });
  return errors;
}

/** Concepts that levels in a gate's scope teach. */
function conceptsInScope(files: LoadedFile[], gate: Gate): Set<string> {
  const out = new Set<string>();
  for (const f of files) {
    const d = f.data;
    if (d.kind === "level" && d.world === gate.world && (gate.chapter === undefined || d.chapter === gate.chapter)) d.concepts.forEach((c) => out.add(c));
  }
  return out;
}

/** At most one capstone per chapter. */
export function checkCapstones(files: LoadedFile[]): string[] {
  const errors: string[] = [];
  const seen = new Map<string, LoadedFile>();
  for (const f of files) {
    const d = f.data;
    if (d.kind !== "level" || !d.capstone) continue;
    const key = `${d.world}/${d.chapter}`;
    const prev = seen.get(key);
    if (prev) errors.push(`${f.path}: capstone second capstone in chapter "${d.chapter}" (also in ${prev.path})`);
    else seen.set(key, f);
  }
  return errors;
}

/** Level `order` must be unique within a chapter. */
export function checkLevelOrders(files: LoadedFile[]): string[] {
  const errors: string[] = [];
  const seen = new Map<string, LoadedFile>();
  for (const f of files) {
    const d = f.data;
    if (d.kind !== "level" || d.order === undefined) continue;
    const key = `${d.world}/${d.chapter}/${d.order}`;
    const prev = seen.get(key);
    if (prev) errors.push(`${f.path}: order duplicate order ${d.order} in chapter "${d.chapter}" (also in ${prev.path})`);
    else seen.set(key, f);
  }
  return errors;
}

/** A per-locale content bundle lives in content/locales/<code>/: the same tree of YAML files, translated, with the same ids. */
export const LOCALES_DIR = "locales";

export function validateDir(contentDir: string, opts: { skip?: readonly string[] } = {}): Report {
  const errors: string[] = [];
  const files: LoadedFile[] = [];
  const paths = existsSync(contentDir) ? walk(contentDir, [], opts.skip ?? []) : [];

  for (const full of paths) {
    const rel = relative(contentDir, full);
    let raw: unknown;
    try {
      raw = parse(readFileSync(full, "utf8"));
    } catch (e) {
      errors.push(`${rel}: yaml ${(e as Error).message.split("\n")[0]}`);
      continue;
    }
    const r = ContentFileSchema.safeParse(raw);
    if (!r.success) {
      for (const i of r.error.issues) errors.push(`${rel}: ${i.path.join(".") || "(root)"} ${i.message}`);
      continue;
    }
    files.push({ path: rel, data: r.data });
  }

  // Unique ids per kind, and collect lookups.
  const byKind: Record<ContentKind, Map<string, LoadedFile>> = {
    concept: new Map(),
    world: new Map(),
    level: new Map(),
    term: new Map(),
    dojoDrill: new Map(),
    estimationDrill: new Map(),
    gate: new Map(),
  };
  for (const f of files) {
    const m = byKind[f.data.kind];
    const prev = m.get(f.data.id);
    if (prev) errors.push(`${f.path}: id duplicate ${f.data.kind} id "${f.data.id}" (also in ${prev.path})`);
    else m.set(f.data.id, f);
  }

  errors.push(...checkLevelOrders(files));
  errors.push(...checkCapstones(files));
  errors.push(...checkExpeditions(files));

  for (const f of files) {
    const d = f.data;
    if (d.kind === "concept") {
      d.prerequisites.forEach((p, i) => {
        if (!byKind.concept.has(p)) errors.push(`${f.path}: prerequisites.${i} unknown concept "${p}"`);
      });
    } else if (d.kind === "level") {
      d.concepts.forEach((c, i) => {
        if (!byKind.concept.has(c)) errors.push(`${f.path}: concepts.${i} unknown concept "${c}"`);
      });
      const world = byKind.world.get(d.world)?.data;
      if (!world || world.kind !== "world") errors.push(`${f.path}: world unknown world "${d.world}"`);
      else if (!world.chapters.some((c) => c.id === d.chapter))
        errors.push(`${f.path}: chapter unknown chapter "${d.chapter}" in world ${d.world}`);
      d.beats.forEach((b, i) => {
        if (b.type === "build") for (const m of checkBuildBeat(b)) errors.push(`${f.path}: beats.${i}.${m}`);
        if (b.type === "configPuzzle") for (const m of checkConfigPuzzle(b)) errors.push(`${f.path}: beats.${i}.${m}`);
        if (b.type === "followPip") for (const m of checkFollowPip(b)) errors.push(`${f.path}: beats.${i}.${m}`);
        if (b.type === "spotTheFlaw") for (const m of checkSpotTheFlaw(b)) errors.push(`${f.path}: beats.${i}.${m}`);
        if (b.type === "speedRound")
          b.items.forEach((it, j) => {
            if (it.concept && !byKind.concept.has(it.concept)) errors.push(`${f.path}: beats.${i}.items.${j}.concept unknown concept "${it.concept}"`);
          });
        if (b.type !== "pictureCards") return;
        b.cards.forEach((c, j) => {
          if (c.reveal && !byKind.term.has(c.reveal.term))
            errors.push(`${f.path}: beats.${i}.cards.${j}.reveal.term unknown term "${c.reveal.term}"`);
        });
      });
    }
    else if (d.kind === "dojoDrill") {
      d.concepts.forEach((c, i) => {
        if (!byKind.concept.has(c)) errors.push(`${f.path}: concepts.${i} unknown concept "${c}"`);
      });
      if (d.level && !byKind.level.has(d.level)) errors.push(`${f.path}: level unknown level "${d.level}"`);
    } else if (d.kind === "estimationDrill") {
      d.concepts.forEach((c, i) => {
        if (!byKind.concept.has(c)) errors.push(`${f.path}: concepts.${i} unknown concept "${c}"`);
      });
    } else if (d.kind === "gate") {
      const world = byKind.world.get(d.world)?.data;
      if (!world || world.kind !== "world") errors.push(`${f.path}: world unknown world "${d.world}"`);
      else if (d.chapter !== undefined && !world.chapters.some((c) => c.id === d.chapter))
        errors.push(`${f.path}: chapter unknown chapter "${d.chapter}" in world ${d.world}`);
      const taught = conceptsInScope(files, d);
      const asked = new Set<string>();
      d.questions.forEach((q, i) => {
        asked.add(q.concept);
        if (!byKind.concept.has(q.concept)) errors.push(`${f.path}: questions.${i}.concept unknown concept "${q.concept}"`);
        else if (!taught.has(q.concept)) errors.push(`${f.path}: questions.${i}.concept "${q.concept}" is not taught in this gate's scope`);
      });
      // A chapter gate covers every concept in its chapter (docs/02 section 6).
      if (d.chapter !== undefined)
        for (const c of [...taught].sort()) if (!asked.has(c)) errors.push(`${f.path}: questions do not cover concept "${c}" taught in chapter "${d.chapter}"`);
    }
  }

  return { files, errors, fileCount: paths.length };
}

/** Expedition numbers are unique across drills. (`requires` only needs to be a valid world id, which the schema checks: later worlds may not exist yet.) */
export function checkExpeditions(files: LoadedFile[]): string[] {
  const errors: string[] = [];
  const seen = new Map<number, string>();
  for (const f of files) {
    if (f.data.kind !== "dojoDrill" || !f.data.expedition) continue;
    const n = f.data.expedition.number;
    const prev = seen.get(n);
    if (prev) errors.push(`${f.path}: expedition.number duplicate expedition number ${n} (also in ${prev})`);
    else seen.set(n, f.path);
  }
  return errors;
}

export function compile(files: LoadedFile[]): Record<ContentKind, Record<string, ContentFile>> {
  const out: Record<ContentKind, Record<string, ContentFile>> = {
    concept: {}, world: {}, level: {}, term: {}, dojoDrill: {}, estimationDrill: {}, gate: {},
  };
  for (const f of files) out[f.data.kind][f.data.id] = f.data;
  return out;
}

export function uncoveredConcepts(files: LoadedFile[]): string[] {
  const taught = new Set<string>();
  for (const f of files) if (f.data.kind === "level") f.data.concepts.forEach((c) => taught.add(c));
  return files
    .filter((f) => f.data.kind === "concept" && !taught.has(f.data.id))
    .map((f) => f.data.id)
    .sort();
}
