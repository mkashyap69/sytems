import { describe, expect, it } from 'vitest';
import type { DojoDrill } from '@stackopolis/content-schema';
import content from '../../generated/content.json';
import { drillEvent, flowProgress, flowReducer, initFlow, scoreFlow, type DrillFlow, type FlowAction } from './flow';

const drill = (content as unknown as { dojoDrill: Record<string, DojoDrill> }).dojoDrill['dojo.url-shortener']!;
const run = (s: DrillFlow, ...as: FlowAction[]) => as.reduce((cur, a) => flowReducer(drill, cur, a), s);

describe('Seven Doors drill flow', () => {
  it('goes write, assess, next door, through all seven doors to the summary', () => {
    let s = initFlow();
    expect([s.door, s.stage]).toEqual([0, 'write']);
    for (let d = 0; d < 7; d++) {
      expect([s.door, s.stage]).toEqual([d, 'write']);
      s = run(s, { type: 'next' });
      expect([s.door, s.stage]).toEqual([d, 'assess']);
      s = run(s, { type: 'next' });
    }
    expect(s.stage).toBe('summary');
    expect(s.door).toBe(6);
  });

  it('keeps notes per door and only while writing', () => {
    let s = run(initFlow(), { type: 'notes', text: 'create + redirect' });
    expect(s.notes).toEqual({ 1: 'create + redirect' });
    s = run(s, { type: 'next' }, { type: 'notes', text: 'ignored while assessing' });
    expect(s.notes[1]).toBe('create + redirect');
    s = run(s, { type: 'next' }, { type: 'notes', text: '40 writes/s' });
    expect(s.notes).toEqual({ 1: 'create + redirect', 2: '40 writes/s' });
  });

  it('ticks and unticks checklist items of the door on the board, and only while assessing', () => {
    let s = run(initFlow(), { type: 'toggle', id: 'functional' });
    expect(s.checked).toEqual({});
    s = run(s, { type: 'next' }, { type: 'toggle', id: 'functional' }, { type: 'toggle', id: 'scope' });
    expect(s.checked[1]).toEqual(['functional', 'scope']);
    s = run(s, { type: 'toggle', id: 'functional' });
    expect(s.checked[1]).toEqual(['scope']);
    expect(run(s, { type: 'toggle', id: 'write-qps' }).checked).toEqual(s.checked);
  });

  it('back returns from assess to the notes without losing ticks', () => {
    const s = run(initFlow(), { type: 'next' }, { type: 'toggle', id: 'scope' }, { type: 'back' });
    expect(s.stage).toBe('write');
    expect(s.checked[1]).toEqual(['scope']);
    expect(run(initFlow(), { type: 'back' }).stage).toBe('write');
  });

  it('progress runs from 0 to 1', () => {
    expect(flowProgress(drill, initFlow())).toBe(0);
    expect(flowProgress(drill, run(initFlow(), { type: 'next' }))).toBeCloseTo(0.5 / 7);
    expect(flowProgress(drill, { ...initFlow(), stage: 'summary' })).toBe(1);
  });

  it('scoring is scoreDrill: the checked boxes decide each door 0 to 3', () => {
    const everything = Object.fromEntries(drill.doors.map((d) => [d.door, d.checklist.map((c) => c.id)]));
    const full = scoreFlow(drill, { ...initFlow(), stage: 'summary', checked: everything });
    expect(full.readiness).toBe(1);
    expect(full.doors.every((d) => d.rubric === 3)).toBe(true);
    const none = scoreFlow(drill, { ...initFlow(), stage: 'summary' });
    expect(none.readiness).toBe(0);
    expect(none.improvements.length).toBeGreaterThan(0);
    const half = scoreFlow(drill, { ...initFlow(), stage: 'summary', checked: { 1: drill.doors[0]!.checklist.map((c) => c.id) } });
    expect(half.doors[0]!.rubric).toBe(3);
    expect(half.readiness).toBeCloseTo(3 / 21);
  });

  it('the event carries the drill marker and a score from 0 to 1', () => {
    expect(drillEvent(drill, { readiness: 0.52 })).toEqual({ type: 'InterviewScored', conceptIds: ['drill:dojo.url-shortener'], score: 0.52 });
    expect(drillEvent(drill, { readiness: 3 }).score).toBe(1);
  });

  it('restart starts over', () => {
    expect(run(initFlow(), { type: 'next' }, { type: 'restart' })).toEqual(initFlow());
  });
});
