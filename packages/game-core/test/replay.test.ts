import { describe, expect, it } from 'vitest';
import { initialState, reduce, replay, type GameEvent } from '../src';
import { DAY, T0, level, onboard, review, uid } from './helpers';

const log = (): GameEvent[] => [
  onboard(10),
  level(T0 + 1000, 50, 'a', { conceptIds: ['k1'] }),
  { id: uid(), at: T0 + 2000, type: 'BeatAnswered', conceptId: 'k1', correct: true },
  review(T0 + DAY + 5, 3),
  { id: uid(), at: T0 + DAY + 10, type: 'SessionFinished', minutes: 12 },
  level(T0 + 2 * DAY, 30, 'b'),
];

describe('replay', () => {
  it('is idempotent by event id for any duplicate pattern', () => {
    const events = log();
    const base = replay(events);
    expect(replay([...events, ...events])).toEqual(base);
    expect(replay([...events].reverse())).toEqual(base);
    expect(replay([events[3]!, ...events, events[3]!, events[1]!])).toEqual(base);
    let s = initialState();
    for (const e of [...events, ...events]) s = reduce(s, e);
    expect(s).toEqual(replay(events, initialState()));
  });
  it('reduce ignores an already seen event (same reference)', () => {
    const s = reduce(initialState(), onboard(10));
    const e = level(T0, 50, 'x');
    const once = reduce(s, e);
    expect(reduce(once, e)).toBe(once);
  });
  it('xp: first completion pays full, repeat pays only improvement, review pays 2', () => {
    const s = replay([
      onboard(10),
      level(T0, 30, 'a'),
      level(T0 + 10, 30, 'a'),
      level(T0 + 20, 50, 'a'),
      review(T0 + 30, 3),
    ]);
    expect(s.xp).toBe(50 + 2);
    expect(s.levels['a']?.attempts).toBe(3);
    expect(s.levels['a']?.stars).toBe(3);
  });
  it('state is JSON serialisable', () => {
    const s = replay(log());
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
