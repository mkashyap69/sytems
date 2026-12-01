// Pure: Config Puzzle. The player picks one value per control; the picks are applied to the authored graph (applyConfig from
// @stackopolis/dojo) and the same engine run that grades a Build grades them against the goals.
import type { ConfigControl, ConfigPuzzleBeat } from '@stackopolis/content-schema';
import { applyConfig, referenceSelection, startingSelection, type ConfigSelection } from '@stackopolis/dojo/config';
import type { Evaluation, Goal, GraphSpec, SimResult } from '@stackopolis/sim-engine';
import type { Engine } from '../../engine/load';

export const CONFIG_SEED = 7;
/** Used when a puzzle authors no scenario: gentle steady traffic. */
export const DEFAULT_CONFIG_SCENARIO = { readRps: 100, writeRps: 10, curve: 'steady', durationSec: 20 } as const;

export const initSelection = (beat: Pick<ConfigPuzzleBeat, 'controls'>): ConfigSelection => startingSelection(beat.controls);

/** Pick a value for a control. A value the control does not offer is ignored. */
export function select(beat: Pick<ConfigPuzzleBeat, 'controls'>, sel: ConfigSelection, controlId: string, value: number): ConfigSelection {
  const c = beat.controls.find((x) => x.id === controlId);
  if (!c || !c.values.some((v) => v.value === value)) return sel;
  return { ...sel, [controlId]: value };
}

/** The authored graph with the picked values applied: what the engine will run. */
export function configuredGraph(beat: Pick<ConfigPuzzleBeat, 'graph' | 'controls'>, sel: ConfigSelection): GraphSpec {
  return applyConfig(beat.graph as GraphSpec, beat.controls, sel);
}

export const valueLabel = (c: ConfigControl, value: number): string => c.values.find((v) => v.value === value)?.label ?? String(value);

/** Controls whose pick differs from where they started. */
export const changedControls = (beat: Pick<ConfigPuzzleBeat, 'controls'>, sel: ConfigSelection): string[] =>
  beat.controls.filter((c) => (sel[c.id] ?? c.start) !== c.start).map((c) => c.id);

export const matchesReference = (beat: Pick<ConfigPuzzleBeat, 'reference' | 'controls'>, sel: ConfigSelection): boolean => {
  const ref = referenceSelection(beat);
  return beat.controls.every((c) => (sel[c.id] ?? c.start) === (ref[c.id] ?? c.start));
};
export const referencePicks = (beat: Pick<ConfigPuzzleBeat, 'reference' | 'controls'>): ConfigSelection => ({ ...initSelection(beat), ...referenceSelection(beat) });

export interface ConfigRun {
  graph: ReturnType<Engine['buildGraph']>;
  result: SimResult;
  evaluation: Evaluation;
}

/** Runs the picks on the loaded engine and grades them against the beat's goals. */
export function runConfig(engine: Pick<Engine, 'buildGraph' | 'buildScenario' | 'simulate' | 'evaluate' | 'toSimGoal'>, beat: Pick<ConfigPuzzleBeat, 'graph' | 'controls' | 'goals' | 'scenario'>, sel: ConfigSelection): ConfigRun {
  const graph = engine.buildGraph(configuredGraph(beat, sel));
  const goals = beat.goals.map((g) => engine.toSimGoal(g as Record<string, unknown>)).filter((g): g is Goal => g !== undefined);
  const result = engine.simulate(graph, engine.buildScenario(beat.scenario ?? { ...DEFAULT_CONFIG_SCENARIO }), { seed: CONFIG_SEED });
  return { graph, result, evaluation: engine.evaluate(graph, result, goals) };
}
