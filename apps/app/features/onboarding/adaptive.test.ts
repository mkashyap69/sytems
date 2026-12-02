import { describe, expect, it } from 'vitest';
import type { Gate } from '@stackopolis/content-schema';
import type { Curriculum } from '@stackopolis/game-core/core';
import { buildPlan, chaptersOf, conceptChapters, isDone, nextAsk, respond, startOf } from './adaptive';

const curriculum: Curriculum = [
  { id: 'w0', chapters: ['a', 'b', 'c', 'd'].map((id) => ({ id, levels: [{ id: `w0.${id}` }] })) },
  { id: 'w1', chapters: ['e', 'f'].map((id) => ({ id, levels: [{ id: `w1.${id}` }] })) },
];
const levelConcepts = { 'w0.a': ['ca'], 'w0.b': ['cb'], 'w0.c': ['cc'], 'w0.d': ['cd'], 'w1.e': ['ce'], 'w1.f': ['cf', 'cb'] };
const q = (id: string, concept: string) => ({ id, kind: 'trueFalse' as const, concept, difficulty: 2, statement: id, answer: true, explanation: 'x' });
const gate = (id: string, world: string, concepts: string[]): Gate =>
  ({ kind: 'gate', id, title: 't', plainTitle: 'p', world, passMark: 0.8, questions: concepts.map((c, i) => q(`${id}-${i}`, c)) }) as unknown as Gate;
const gates = [gate('g0', 'w0', ['ca', 'cb', 'cb', 'cc', 'cd', 'cd', 'ca']), gate('g1', 'w1', ['ce', 'cf', 'cb'])];

describe('placement plan', () => {
  it('lists every chapter in curriculum order', () => {
    expect(chaptersOf(curriculum).map((c) => c.chapterId)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
  it('maps each concept to the first chapter of its own world that teaches it', () => {
    const m = conceptChapters(curriculum, levelConcepts);
    expect(m['w1']!['cb']).toBe('f');
    expect(m['w0']!['cb']).toBe('b');
  });
  it('builds a pool across worlds and asks nearest the middle first', () => {
    const plan = buildPlan(curriculum, gates, levelConcepts);
    expect(plan.state.items).toHaveLength(10);
    const first = nextAsk(plan, plan.state)!;
    expect(first.itemId.startsWith('g0/')).toBe(true);
  });
});

function run(correct: (itemId: string) => boolean) {
  const plan = buildPlan(curriculum, gates, levelConcepts);
  let s = plan.state;
  let n = 0;
  for (let ask = nextAsk(plan, s); ask && n < 20; ask = nextAsk(plan, s), n++) s = respond(s, ask, correct(ask.itemId) ? true : null);
  return { plan, s, n };
}

describe('adaptive run', () => {
  it('asks between 6 and 10 items and stops', () => {
    const { s, n } = run(() => true);
    expect(n).toBeGreaterThanOrEqual(6);
    expect(n).toBeLessThanOrEqual(10);
    expect(isDone(s)).toBe(true);
  });
  it('knowing nothing starts at the very first chapter', () => {
    const { s } = run(() => false);
    expect(startOf(s)).toMatchObject({ worldId: 'w0', chapterId: 'a', right: 0 });
  });
  it('a miss pulls the start back to the chapter of the miss', () => {
    // Everything in chapter c or later is wrong; the rest is right.
    const { plan, s } = run((id) => (plan0(id) < 2));
    const start = startOf(s)!;
    expect(start.right).toBeGreaterThan(0);
    expect(['c', 'd', 'e', 'f']).toContain(start.chapterId);
    expect(plan.state.items.length).toBeGreaterThan(0);
  });
  it('knowing everything starts past the highest chapter answered', () => {
    const { s } = run(() => true);
    const start = startOf(s)!;
    expect(start.right).toBe(start.total);
    expect(['c', 'd', 'e', 'f']).toContain(start.chapterId);
  });
  it('"not sure" counts as a miss and has no answer', () => {
    const plan = buildPlan(curriculum, gates, levelConcepts);
    const ask = nextAsk(plan, plan.state)!;
    expect(respond(plan.state, ask, null).asked[0]!.correct).toBe(false);
    expect(respond(plan.state, ask, true).asked[0]!.correct).toBe(true);
    expect(respond(plan.state, ask, false).asked[0]!.correct).toBe(false);
  });
  it('no questions means no start', () => {
    expect(startOf(buildPlan(curriculum, [], levelConcepts).state)).toBeNull();
  });
});

/** Position of an item's chapter (0 to 5), read from the item id's gate and question index. */
function plan0(itemId: string): number {
  const plan = buildPlan(curriculum, gates, levelConcepts);
  return plan.state.items.find((i) => i.id === itemId)!.position;
}
