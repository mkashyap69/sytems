import { describe, expect, it } from 'vitest';
import { isUuid, toEventId } from '../ids/uuid';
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
    expect(isUuid(e.id)).toBe(true);
    store.record({ id: 'same', type: 'LevelCompleted', levelId: 'l', stars: 1, xp: 30 });
    store.record({ id: 'same', type: 'LevelCompleted', levelId: 'l', stars: 1, xp: 30 });
    expect(store.getSnapshot().events.filter((x) => x.id === toEventId('same'))).toHaveLength(1);
    expect(store.getSnapshot().state.xp).toBe(30);
  });

  it('gives every event a UUID: random v4 when no id, deterministic v5 for a name, the same UUID when given one', async () => {
    let n = 0;
    const store = createProgressStore({ storage: fakeStorage().storage, now: () => T0, rand: () => (n++ % 97) / 97 });
    await store.load();
    const a = store.record({ type: 'SessionStarted' });
    const b = store.record({ type: 'SessionStarted' });
    expect(a.id).not.toBe(b.id);
    expect(a.id[14]).toBe('4');
    const named = store.record({ id: 'lc:abc', type: 'LevelCompleted', levelId: 'l', stars: 1, xp: 30 });
    expect(named.id).toBe(toEventId('lc:abc'));
    expect(isUuid(named.id)).toBe(true);
    const u = '11111111-1111-4111-8111-111111111111';
    expect(store.record({ id: u, type: 'SessionStarted' }).id).toBe(u);
  });

  it('uses the injected id source and reports newly recorded events once', async () => {
    const seen: string[] = [];
    const store = createProgressStore({
      storage: fakeStorage().storage,
      now: () => T0,
      newId: () => '22222222-2222-4222-8222-222222222222',
      onRecord: (e) => seen.push(e.id),
    });
    await store.load();
    store.record({ type: 'SessionStarted' });
    store.record({ id: 'x', type: 'SessionStarted' });
    store.record({ id: 'x', type: 'SessionStarted' });
    expect(seen).toEqual(['22222222-2222-4222-8222-222222222222', toEventId('x')]);
  });

  it('migrates stored non-UUID ids to v5 UUIDs, keeping replays idempotent', async () => {
    const legacy = [
      { id: 'default-timezone', at: T0, type: 'TimezoneChanged', tz: 60 },
      { id: 'lc:abc', at: T0, type: 'LevelCompleted', levelId: 'l', stars: 2, xp: 40 },
      { id: '11111111-1111-4111-8111-111111111111', at: T0, type: 'SessionStarted' },
    ];
    const a = make({ [EVENTS_KEY]: JSON.stringify(legacy) });
    await a.store.load();
    const ids = a.store.getSnapshot().events.map((e) => e.id);
    expect(ids).toEqual([toEventId('default-timezone'), toEventId('lc:abc'), '11111111-1111-4111-8111-111111111111']);
    expect(ids.every(isUuid)).toBe(true);
    expect(a.store.getSnapshot().state.xp).toBe(40);
    await a.store.flush();
    expect((JSON.parse(a.data[EVENTS_KEY]!) as { id: string }[]).every((e) => isUuid(e.id))).toBe(true);
    // Replaying the old id after migration (e.g. the same level finished again with the old scheme) is a no-op.
    a.store.record({ id: 'lc:abc', type: 'LevelCompleted', levelId: 'l', stars: 2, xp: 40 });
    ensureDefaults(a.store, 60);
    expect(a.store.getSnapshot().events).toHaveLength(3);
    expect(a.store.getSnapshot().state.xp).toBe(40);
    // Migrating twice gives the same ids.
    const b = make(a.data);
    await b.store.load();
    expect(b.store.getSnapshot().events.map((e) => e.id)).toEqual(ids);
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

  it('a named event is one event per log, however often it is recorded', async () => {
    const { store } = make();
    await store.load();
    const a = store.record({ name: 'onboarding-completed', type: 'OnboardingCompleted', dailyGoalMinutes: 10 });
    const b = store.record({ name: 'onboarding-completed', type: 'OnboardingCompleted', dailyGoalMinutes: 10 });
    expect(b.id).toBe(a.id);
    expect(isUuid(a.id)).toBe(true);
    expect(store.getSnapshot().events).toHaveLength(1);
    expect('name' in a).toBe(false);
  });

  it('two logs give the same name different ids; a reload of one keeps its id', async () => {
    const mk = (seed: number) => {
      const fs = fakeStorage();
      let n = seed;
      const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);
      return { ...fs, store: createProgressStore({ storage: fs.storage, now: () => T0, rand }), rand };
    };
    const a = mk(1);
    const b = mk(99);
    await a.store.load();
    await b.store.load();
    ensureDefaults(a.store, 0);
    ensureDefaults(b.store, 0);
    const ida = a.store.getSnapshot().events[0]!.id;
    const idb = b.store.getSnapshot().events[0]!.id;
    expect(ida).not.toBe(idb);
    await a.store.flush();
    const again = createProgressStore({ storage: a.storage, now: () => T0, rand: () => 0.123 });
    await again.load();
    ensureDefaults(again, 0);
    expect(again.getSnapshot().events.map((e) => e.id)).toEqual([ida]);
  });

  it('ids already stored are not changed, and an old unsalted name is not recorded again', async () => {
    const legacyId = toEventId('default-timezone');
    const other = '33333333-3333-4333-8333-333333333333';
    const log = [
      { id: legacyId, at: 1, type: 'TimezoneChanged', tz: 60 },
      { id: other, at: 2, type: 'SessionStarted' },
    ];
    const { store, data } = make({ [EVENTS_KEY]: JSON.stringify(log) });
    await store.load();
    ensureDefaults(store, 60);
    expect(store.getSnapshot().events.map((e) => e.id)).toEqual([legacyId, other]);
    await store.flush();
    expect(JSON.parse(data[EVENTS_KEY]!).map((e: { id: string }) => e.id)).toEqual([legacyId, other]);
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
