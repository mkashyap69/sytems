import { describe, expect, it } from 'vitest';
import { createProgressStore, ensureDefaults, EVENTS_KEY, type KeyValueStorage } from './store';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  const storage: KeyValueStorage = {
    getItem: async (k) => data[k] ?? null,
    setItem: async (k, v) => {
      data[k] = v;
    },
  };
  return { data, storage };
}

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 5, 12);

function make(initial: Record<string, string> = {}, t = { now: T0 }) {
  const fs = fakeStorage(initial);
  const store = createProgressStore({ storage: fs.storage, now: () => t.now, rand: () => 0.5 });
  return { ...fs, store, t };
}

describe('progress store', () => {
  it('starts empty and not ready, then loads', async () => {
    const { store } = make();
    expect(store.getSnapshot().ready).toBe(false);
    await store.load();
    expect(store.getSnapshot().ready).toBe(true);
    expect(store.getSnapshot().events).toEqual([]);
  });

  it('replays the persisted log into PlayerState', async () => {
    const a = make();
    await a.store.load();
    a.store.record({ type: 'LevelCompleted', levelId: 'w0.x', stars: 2, xp: 40, conceptIds: ['c1'] });
    await a.store.flush();
    const b = make(a.data);
    await b.store.load();
    expect(b.store.getSnapshot().state.xp).toBe(40);
    expect(b.store.getSnapshot().state.levels['w0.x']?.stars).toBe(2);
    expect(b.store.getSnapshot().state.cards.c1).toBeDefined();
  });

  it('fills in id and time, and ignores a repeated id', async () => {
    const { store } = make();
    await store.load();
    const e = store.record({ type: 'SessionStarted' });
    expect(e.at).toBe(T0);
    expect(e.id.length).toBeGreaterThan(0);
    store.record({ id: 'same', type: 'LevelCompleted', levelId: 'l', stars: 1, xp: 30 });
    store.record({ id: 'same', type: 'LevelCompleted', levelId: 'l', stars: 1, xp: 30 });
    expect(store.getSnapshot().events.filter((x) => x.id === 'same')).toHaveLength(1);
    expect(store.getSnapshot().state.xp).toBe(30);
  });

  it('keeps events recorded before the load finished', async () => {
    const a = make();
    await a.store.load();
    a.store.record({ id: 'old', type: 'LevelCompleted', levelId: 'l1', stars: 1, xp: 30 });
    await a.store.flush();
    const b = make(a.data);
    b.store.record({ id: 'early', type: 'LevelCompleted', levelId: 'l2', stars: 1, xp: 30 });
    await b.store.load();
    expect(b.store.getSnapshot().state.xp).toBe(60);
    await b.store.flush();
    expect(JSON.parse(b.data[EVENTS_KEY]!)).toHaveLength(2);
  });

  it('notifies subscribers and gives a new snapshot per change', async () => {
    const { store } = make();
    await store.load();
    let calls = 0;
    const off = store.subscribe(() => calls++);
    const before = store.getSnapshot();
    store.record({ type: 'SessionStarted' });
    expect(calls).toBe(1);
    expect(store.getSnapshot()).not.toBe(before);
    off();
    store.record({ type: 'SessionStarted' });
    expect(calls).toBe(1);
  });

  it('survives a corrupt log by keeping a copy and starting fresh', async () => {
    const { store, data } = make({ [EVENTS_KEY]: '{not json' });
    await store.load();
    expect(store.getSnapshot().events).toEqual([]);
    expect(data[`${EVENTS_KEY}.corrupt`]).toBe('{not json');
  });

  it('survives storage that throws', async () => {
    const store = createProgressStore({
      storage: { getItem: async () => { throw new Error('no'); }, setItem: async () => { throw new Error('no'); } },
      now: () => T0,
    });
    await store.load();
    store.record({ type: 'SessionStarted' });
    await store.flush();
    expect(store.getSnapshot().events).toHaveLength(1);
  });
});

describe('ensureDefaults', () => {
  it('records the timezone once, even when called again or after a reload', async () => {
    const a = make();
    await a.store.load();
    ensureDefaults(a.store, 60);
    ensureDefaults(a.store, 60);
    expect(a.store.getSnapshot().events.filter((e) => e.type === 'TimezoneChanged')).toHaveLength(1);
    expect(a.store.getSnapshot().state.settings.tz).toBe(60);
    await a.store.flush();
    const b = make(a.data);
    await b.store.load();
    ensureDefaults(b.store, 60);
    expect(b.store.getSnapshot().events).toHaveLength(1);
  });

  it('does not set a goal or mark the player as onboarded', async () => {
    const { store } = make();
    await store.load();
    ensureDefaults(store, 0);
    expect(store.getSnapshot().events.some((e) => e.type === 'DailyGoalChanged' || e.type === 'OnboardingCompleted')).toBe(false);
    expect(store.getSnapshot().state.settings.onboarded).toBe(false);
  });

  it('onboarding records the goal the player picked', async () => {
    const { store } = make();
    await store.load();
    ensureDefaults(store, 0);
    store.record({ id: 'dg', type: 'DailyGoalChanged', dailyGoalMinutes: 20 });
    store.record({ id: 'oc', type: 'OnboardingCompleted', dailyGoalMinutes: 20 });
    expect(store.getSnapshot().state.settings).toMatchObject({ dailyGoalMinutes: 20, onboarded: true });
  });

  it('a level done today then a review due after a day', async () => {
    const { store, t } = make();
    await store.load();
    ensureDefaults(store, 0);
    store.record({ type: 'LevelCompleted', levelId: 'l', stars: 2, xp: 40, conceptIds: ['c1'] });
    expect(Object.values(store.getSnapshot().state.cards).filter((c) => c.due <= t.now)).toHaveLength(0);
    expect(Object.values(store.getSnapshot().state.cards).filter((c) => c.due <= t.now + DAY)).toHaveLength(1);
  });
});
