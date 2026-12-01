import { describe, expect, it } from 'vitest';
import type { SpeedRoundBeat } from '@stackopolis/content-schema';
import { answer, elapsedSec, formatClock, initRound, resultOf, scoredItems, startRound, tick, timeLeftSec } from './speedRoundView';

const round = {
  timeLimitSec: 30,
  items: [
    { kind: 'trueFalse', id: 'a', statement: 's', answer: true, explanation: 'e', concept: 'c1' },
    { kind: 'trueFalse', id: 'b', statement: 's', answer: false, explanation: 'e' },
    { kind: 'pickOne', id: 'c', question: 'q', choices: ['x', 'y', 'z'], answerIndex: 1, explanation: 'e' },
    { kind: 'trueFalse', id: 'd', statement: 's', answer: true, explanation: 'e' },
    { kind: 'trueFalse', id: 'e', statement: 's', answer: true, explanation: 'e' },
  ],
} as unknown as Pick<SpeedRoundBeat, 'timeLimitSec' | 'items'>;
const T0 = 1_000_000;

describe('speed round clock and flow', () => {
  it('waits for start, then counts down from the limit', () => {
    const s = initRound();
    expect(s.phase).toBe('ready');
    expect(answer(round, s, true, T0)).toBe(s);
    const r = startRound(s, T0);
    expect(r.phase).toBe('running');
    expect(elapsedSec(r, T0 + 4500)).toBe(4.5);
    expect(timeLeftSec(round, r, T0 + 4500)).toBe(25.5);
    expect(formatClock(25.5)).toBe('0:26');
    expect(formatClock(75)).toBe('1:15');
  });

  it('answers advance the item and the last one ends the round with the time it took', () => {
    let s = startRound(initRound(), T0);
    const given = [true, false, 1, true, true] as const;
    given.forEach((v, i) => {
      s = answer(round, s, v, T0 + (i + 1) * 2000);
    });
    expect(s.phase).toBe('done');
    expect(s.finishedAtSec).toBe(10);
    const r = resultOf(round, s);
    expect(r).toMatchObject({ correct: 5, total: 5, accuracy: 1, passed: true });
    // two thirds of the time is left: 5 right x 100 x 0.5 x (20/30) x accuracy 1.
    expect(r.timeBonusPoints).toBe(167);
    expect(r.points).toBe(667);
  });

  it('a slower finish earns a smaller time bonus', () => {
    const run = (gapMs: number) => {
      let s = startRound(initRound(), T0);
      [true, false, 1, true, true].forEach((v, i) => (s = answer(round, s, v, T0 + (i + 1) * gapMs)));
      return resultOf(round, s);
    };
    expect(run(2000).timeBonusPoints).toBeGreaterThan(run(5000).timeBonusPoints);
  });

  it('the clock running out ends the round; late answers do not count', () => {
    let s = startRound(initRound(), T0);
    s = answer(round, s, true, T0 + 3000);
    expect(tick(round, s, T0 + 29_000)).toBe(s);
    const out = tick(round, s, T0 + 30_000);
    expect(out).toMatchObject({ phase: 'done', timedOut: true, finishedAtSec: 30 });
    expect(answer(round, s, false, T0 + 31_000).phase).toBe('done');
    const r = resultOf(round, out);
    expect(r.correct).toBe(1);
    expect(r.passed).toBe(false);
    expect(r.timeBonusPoints).toBe(0);
    expect(timeLeftSec(round, out, T0 + 99_000)).toBe(0);
  });

  it('every item is reported for BeatAnswered, missed ones as wrong, with their own concept', () => {
    let s = startRound(initRound(), T0);
    s = answer(round, s, true, T0 + 1000);
    s = tick(round, s, T0 + 40_000);
    expect(scoredItems(round, resultOf(round, s))).toEqual([
      { correct: true, concept: 'c1' },
      { correct: false, concept: undefined },
      { correct: false, concept: undefined },
      { correct: false, concept: undefined },
      { correct: false, concept: undefined },
    ]);
  });
});
