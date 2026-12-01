import { describe, expect, it } from 'vitest';
import type { EstimationDrill } from '@stackopolis/content-schema';
import content from '../../generated/content.json';
import { checkItem, gymEvent, initGym, itemOf, nextItem, setGuess, summarize } from './gym';

const drill = (content as unknown as { estimationDrill: Record<string, EstimationDrill> }).estimationDrill['dojo.estimation-gym-1']!;

function play(guesses: (number | null)[]) {
  let s = initGym();
  for (const g of guesses) {
    s = setGuess(s, g);
    s = nextItem(drill, checkItem(drill, s));
  }
  return s;
}

describe('estimation gym', () => {
  it('check needs a guess, and the guess locks after checking', () => {
    const s = initGym();
    expect(checkItem(drill, s)).toBe(s);
    const c = checkItem(drill, setGuess(s, 1000));
    expect(c.checked).toBe(true);
    expect(setGuess(c, 5)).toBe(c);
    expect(nextItem(drill, s)).toBe(s);
  });

  it('moves one item at a time and finishes after the last', () => {
    const s = play(drill.items.map((i) => i.answer));
    expect(s.finished).toBe(true);
    expect(Object.keys(s.scores)).toHaveLength(drill.items.length);
    expect(itemOf(drill, play([drill.items[0]!.answer]))!.id).toBe(drill.items[1]!.id);
  });

  it('exact answers earn full credit; wild guesses earn none, with "too high by about" feedback', () => {
    const exact = summarize(drill, play(drill.items.map((i) => i.answer)));
    expect(exact).toMatchObject({ credit: 1, fullCredit: drill.items.length, weakest: undefined });
    const wild = play(drill.items.map((i) => i.answer * 1000));
    const sum = summarize(drill, wild);
    expect(sum.credit).toBe(0);
    expect(sum.weakest).toBeDefined();
    expect(wild.scores[drill.items[0]!.id]!.feedback).toMatch(/Too high by about 3 orders of magnitude/);
  });

  it('finds the weakest kind of sum', () => {
    const guesses = drill.items.map((i, k) => (k === 0 ? i.answer * 100 : i.answer));
    const sum = summarize(drill, play(guesses));
    expect(sum.weakest).toBe(drill.items[0]!.category);
    expect(sum.fullCredit).toBe(drill.items.length - 1);
  });

  it('records one score from 0 to 1 under the gym marker', () => {
    expect(gymEvent(drill, { credit: 0.75 })).toEqual({ type: 'InterviewScored', conceptIds: ['gym:dojo.estimation-gym-1'], score: 0.75 });
  });
});
