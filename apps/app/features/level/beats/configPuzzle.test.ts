import { describe, expect, it } from 'vitest';
import type { ConfigPuzzleBeat, Level } from '@stackopolis/content-schema';
import * as engine from '@stackopolis/sim-engine';
import content from '../../../generated/content.json';
import { changedControls, configuredGraph, initSelection, matchesReference, referencePicks, runConfig, select, valueLabel } from './configPuzzle';

const level = (content as unknown as { level: Record<string, Level> }).level['w2.practice-window-under-load']!;
const beat = level.beats.find((b) => b.type === 'configPuzzle') as ConfigPuzzleBeat;
const nodeOf = (g: ReturnType<typeof configuredGraph>, id: string) => g.nodes.find((n) => n.id === id)!;

describe('config puzzle selection', () => {
  it('starts every control at its start value', () => {
    expect(initSelection(beat)).toEqual({ 'shelf-life': 0.2, cooks: 400 });
    expect(changedControls(beat, initSelection(beat))).toEqual([]);
  });

  it('only accepts values the control offers', () => {
    const start = initSelection(beat);
    expect(select(beat, start, 'cooks', 1200)).toEqual({ 'shelf-life': 0.2, cooks: 1200 });
    expect(select(beat, start, 'cooks', 999)).toBe(start);
    expect(select(beat, start, 'nope', 1)).toBe(start);
  });

  it('the selection lands on the graph: capacity on the Kitchen, hit ratio on the shelf', () => {
    const g0 = configuredGraph(beat, initSelection(beat));
    expect(nodeOf(g0, 'kitchen').capacityRps).toBe(400);
    expect(nodeOf(g0, 'shelf').config?.hitRatioTarget).toBe(0.2);
    const g = configuredGraph(beat, select(beat, select(beat, initSelection(beat), 'cooks', 2400), 'shelf-life', 0.9));
    expect(nodeOf(g, 'kitchen').capacityRps).toBe(2400);
    expect(nodeOf(g, 'shelf').config?.hitRatioTarget).toBe(0.9);
    // the authored graph is never mutated
    expect(nodeOf(beat.graph as never, 'kitchen').capacityRps).toBe(400);
  });

  it('labels values and spots the reference picks', () => {
    expect(valueLabel(beat.controls[0]!, 0.9)).toBe('10 minutes');
    expect(matchesReference(beat, initSelection(beat))).toBe(false);
    expect(matchesReference(beat, referencePicks(beat))).toBe(true);
    expect(changedControls(beat, referencePicks(beat))).toEqual(['shelf-life', 'cooks']);
  });
});

describe('config puzzle run on the real engine', () => {
  it('the starting settings miss the goals and the reference settings meet them', () => {
    const start = runConfig(engine, beat, initSelection(beat));
    expect(start.evaluation.passed).toBe(false);
    const ref = runConfig(engine, beat, referencePicks(beat));
    expect(ref.evaluation.passed).toBe(true);
    expect(ref.evaluation.results.every((r) => r.passed)).toBe(true);
  });
  it('one control alone is not enough here', () => {
    expect(runConfig(engine, beat, select(beat, initSelection(beat), 'cooks', 2400)).evaluation.passed).toBe(false);
  });
});
