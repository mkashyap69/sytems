import { describe, expect, it } from 'vitest';
import { createProgressStore } from './store';

const T0 = Date.UTC(2026, 0, 5, 12);
const make = (replayOptions?: { worldSizes: Record<string, number> }) => {
  const data: Record<string, string> = {};
  return createProgressStore({
    storage: { getItem: async (k) => data[k] ?? null, setItem: async (k, v) => void (data[k] = v) },
    now: () => T0,
    rand: () => 0.5,
    ...(replayOptions ? { replayOptions } : {}),
  });
};

describe('progress store with real world sizes', () => {
  const finish = (s: ReturnType<typeof make>) => {
    s.record({ id: 'lv-a', type: 'LevelCompleted', levelId: 'w0.a', stars: 2, xp: 20 });
    s.record({ id: 'lv-b', type: 'LevelCompleted', levelId: 'w0.b', stars: 2, xp: 20 });
  };
  it('the world badge follows the content sizes it is given', async () => {
    const s = make({ worldSizes: { w0: 2 } });
    await s.load();
    finish(s);
    expect(s.getSnapshot().state.achievements['world-w0']).toBeDefined();
  });
  it('without options the built-in sizes apply', async () => {
    const s = make();
    await s.load();
    finish(s);
    expect(s.getSnapshot().state.achievements['world-w0']).toBeUndefined();
  });
});
