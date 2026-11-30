import { describe, expect, it } from 'vitest';
import { initialState, reduceWith, replay, type GameEvent } from '../src';
import { T0, level, onboard } from './helpers';

describe('replay with real world sizes', () => {
  const small = { w0: 2 };
  const events = (): GameEvent[] => [onboard(10), level(T0, 50, 'w0.a'), level(T0 + 1000, 50, 'w0.b')];

  it('uses the default sizes when no option is given', () => {
    expect(replay(events()).achievements['world-w0']).toBeUndefined();
  });

  it('unlocks a world badge by the real level count', () => {
    const s = replay(events(), initialState(), { worldSizes: small });
    expect(s.achievements['world-w0']).toBeDefined();
    expect(s.achievements['world-w1']).toBeUndefined();
  });

  it('reduceWith takes the same option and a custom catalog wins', () => {
    const step = reduceWith({ worldSizes: small });
    let s = initialState();
    for (const e of events()) s = step(s, e);
    expect(s.achievements['world-w0']).toBeDefined();
    const none = replay(events(), initialState(), { catalog: [] });
    expect(Object.keys(none.achievements)).toEqual([]);
  });
});
