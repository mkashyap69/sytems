import { describe, expect, it } from 'vitest';
import { initialState, replay, type Curriculum, type GameEvent } from '@stackopolis/game-core/core';
import { evaluateGate } from '@stackopolis/dojo/gate';
import type { Gate } from '@stackopolis/content-schema';
import { chaptersCovered, gateStatus, indexGates, nothingToSkip, testOutEvents } from './gates';

const curriculum: Curriculum = [
  { id: 'w0', chapters: [{ id: 'a', levels: [{ id: 'w0.a1' }, { id: 'w0.a2' }] }, { id: 'b', levels: [{ id: 'w0.cap' }] }] },
  { id: 'w1', chapters: [{ id: 'c', levels: [{ id: 'w1.c1' }] }] },
];
const concepts = { 'w0.a1': ['x'], 'w0.a2': ['y', 'x'], 'w0.cap': ['z'], 'w1.c1': ['q'] };
const worldGate = { id: 'gate.w0', world: 'w0' };
const chapterGate = { id: 'gate.w1.c', world: 'w1', chapter: 'c' };

describe('gate index and coverage', () => {
  it('splits chapter gates from world gates', () => {
    expect(indexGates([worldGate, chapterGate])).toEqual({ world: { w0: 'gate.w0' }, chapter: { 'w1/c': 'gate.w1.c' } });
  });
  it('a world gate covers every chapter, a chapter gate one', () => {
    expect(chaptersCovered(curriculum, worldGate).map((c) => c.chapterId)).toEqual(['a', 'b']);
    expect(chaptersCovered(curriculum, chapterGate).map((c) => c.chapterId)).toEqual(['c']);
    expect(chaptersCovered(curriculum, { id: 'g', world: 'nope' })).toEqual([]);
  });
});

describe('passing a gate', () => {
  it('records one ChapterTestedOut per covered chapter with the chapter concepts, once', () => {
    const ev = testOutEvents(curriculum, worldGate, concepts, true);
    expect(ev).toEqual([
      { type: 'ChapterTestedOut', chapterId: 'a', conceptIds: ['x', 'y'] },
      { type: 'ChapterTestedOut', chapterId: 'b', conceptIds: ['z'] },
    ]);
  });
  it('records nothing for a failed gate', () => {
    expect(testOutEvents(curriculum, worldGate, concepts, false)).toEqual([]);
  });
  it('the events mark the world tested out in the replayed state, but a never-skipped capstone stays', () => {
    const log: GameEvent[] = testOutEvents(curriculum, worldGate, concepts, true).map((e, i) => ({ ...e, id: `e${i}`, at: 1000 + i }));
    const state = replay(log, initialState());
    expect(gateStatus(curriculum, state, worldGate)).toBe('tested-out');
    expect(gateStatus(curriculum, state, chapterGate)).toBe('open');
    expect(state.concepts['x']?.testedOut).toBe(true);
    expect(nothingToSkip(curriculum, state, worldGate)).toBe(false);
    expect(nothingToSkip(curriculum, state, worldGate, new Set(['w0.a1', 'w0.a2', 'w0.cap']))).toBe(true);
  });
});

describe('the real W0 gate through evaluateGate', () => {
  const gate = {
    passMark: 0.8,
    questions: [
      { id: 'q1', kind: 'trueFalse', concept: 'x', difficulty: 1, statement: 's', answer: true, explanation: 'e' },
      { id: 'q2', kind: 'quiz', concept: 'y', difficulty: 1, prompt: 'p', choices: ['a', 'b'], answerIndex: 1, explanation: 'e' },
    ],
  } as unknown as Pick<Gate, 'passMark' | 'questions'>;
  it('passes with every answer right and fails with half', () => {
    expect(evaluateGate(gate, { q1: true, q2: 1 }).passed).toBe(true);
    const half = evaluateGate(gate, { q1: true, q2: 0 });
    expect(half.passed).toBe(false);
    expect(testOutEvents(curriculum, worldGate, concepts, half.passed)).toEqual([]);
  });
});
