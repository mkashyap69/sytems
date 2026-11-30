import { MemoryStorage, type GameEvent, type HydrateResult } from '@stackopolis/api-client';
import { describe, expect, it } from 'vitest';
import { slotKeyForUser } from '../progress/namespace';
import { createProgressStore } from '../progress/store';
import { createHydrator, hydratedKey } from './hydrate';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ev = (n: number, extra: Partial<GameEvent> = {}) => ({ id: U(n), at: 1000 + n, type: 'LevelCompleted', levelId: `l${n}`, stars: 3, xp: 50, ...extra }) as unknown as GameEvent;

async function setup(opts: { server: GameEvent[]; local?: GameEvent[]; user?: string; hydrate?: (local: readonly GameEvent[]) => Promise<HydrateResult> }) {
  const disk = new MemoryStorage();
  const user = opts.user ?? 'member-1';
  const key = slotKeyForUser(user);
  await disk.setItem(key, JSON.stringify(opts.local ?? []));
  const store = createProgressStore({ storage: disk, key, now: () => 5000 });
  await store.load();
  let now = 10_000;
  const timers: { fn: () => void; ms: number }[] = [];
  const calls: { userId: string; local: string[] }[] = [];
  let active: string | null = user;
  const switcher = {
    async hydrate(userId: string, local: readonly GameEvent[]): Promise<HydrateResult> {
      calls.push({ userId, local: local.map((e) => e.id) });
      if (active !== userId) return { ok: false, reason: 'guest' };
      if (opts.hydrate) return opts.hydrate(local);
      const ids = new Set(opts.server.map((e) => e.id));
      return { ok: true, events: [...opts.server, ...local.filter((e) => !ids.has(e.id))], toUpload: local.filter((e) => !ids.has(e.id)).map((e) => e.id), state: undefined as never };
    },
  };
  const h = createHydrator({
    switcher,
    store,
    storage: disk,
    slotKeyForUser,
    now: () => now,
    timers: { setTimeout: (fn, ms) => (timers.push({ fn, ms }), timers.length), clearTimeout: () => {} },
  });
  return { h, store, disk, calls, timers, key, setActive: (u: string | null) => (active = u), advance: (ms: number) => (now += ms) };
}

describe('hydrator', () => {
  it('restores a new device: server events replace the empty local log, then it is not repeated', async () => {
    const t = await setup({ server: [ev(1), ev(2)] });
    expect(await t.h.run({ userId: 'member-1', isAnonymous: false })).toBe('restored');
    expect(t.store.getSnapshot().state.xp).toBeGreaterThan(0);
    expect(t.store.getSnapshot().events.map((e) => e.id)).toEqual([U(1), U(2)]);
    expect(JSON.parse((await t.disk.getItem(t.key))!)).toHaveLength(2);
    expect(await t.disk.getItem(hydratedKey('member-1'))).toBe('10000');
    expect(t.h.getState().status).toBe('idle');
    t.store.record({ type: 'DailyGoalChanged', dailyGoalMinutes: 15 }); // a non-empty log is fresh enough
    expect(await t.h.run({ userId: 'member-1', isAnonymous: false })).toBe('skipped');
    expect(t.calls).toHaveLength(1);
  });

  it('keeps local-only events and lets the caller flush them', async () => {
    const t = await setup({ server: [ev(1)], local: [ev(9)] });
    await t.h.run({ userId: 'member-1', isAnonymous: false });
    expect(t.store.getSnapshot().events.map((e) => e.id).sort()).toEqual([U(1), U(9)]);
  });

  it('checks again when the last download is stale', async () => {
    const t = await setup({ server: [ev(1)], local: [ev(1)] });
    await t.h.run({ userId: 'member-1', isAnonymous: false });
    expect(await t.h.run({ userId: 'member-1', isAnonymous: false })).toBe('skipped');
    t.advance(7 * 3_600_000);
    expect(await t.h.run({ userId: 'member-1', isAnonymous: false })).toBe('restored');
  });

  it('on failure keeps the local log, reports it and retries with backoff', async () => {
    let fail = true;
    const t = await setup({
      server: [ev(1)],
      local: [ev(9)],
      hydrate: async (local) => (fail ? { ok: false, reason: 'offline' } : { ok: true, events: [ev(1), ...local], toUpload: [], state: undefined as never }),
    });
    expect(await t.h.run({ userId: 'member-1', isAnonymous: false })).toBe('failed');
    expect(t.h.getState().status).toBe('failed');
    expect(t.store.getSnapshot().events.map((e) => e.id)).toEqual([U(9)]);
    expect(t.timers).toHaveLength(1);
    fail = false;
    t.timers[0]!.fn(); // the retry timer fires
    await until(() => t.h.getState().status === 'idle');
    expect(t.store.getSnapshot().events.map((e) => e.id).sort()).toEqual([U(1), U(9)]);
  });

  it('retryNow runs a failed download again at once', async () => {
    let fail = true;
    const t = await setup({ server: [ev(1)], hydrate: async () => (fail ? { ok: false, reason: 'server-error' } : { ok: true, events: [ev(1)], toUpload: [], state: undefined as never }) });
    await t.h.run({ userId: 'member-1', isAnonymous: false });
    fail = false;
    const again = t.h.retryNow();
    expect(again).not.toBeNull();
    expect(await again).toBe('restored');
    expect(t.h.retryNow()).toBeNull();
  });

  it('never downloads for an anonymous guest or when signed out', async () => {
    const t = await setup({ server: [ev(1)] });
    expect(await t.h.run({ userId: 'member-1', isAnonymous: true })).toBe('skipped');
    expect(await t.h.run(null)).toBe('skipped');
    expect(t.calls).toHaveLength(0);
    expect(t.store.getSnapshot().events).toHaveLength(0);
  });

  it('drops the answer when another account is on screen, so nothing crosses accounts', async () => {
    let release: (r: HydrateResult) => void = () => {};
    const t = await setup({ server: [], hydrate: () => new Promise<HydrateResult>((r) => (release = r)) });
    const run = t.h.run({ userId: 'member-1', isAnonymous: false });
    await until(() => t.calls.length === 1);
    await t.h.run(null); // signed out while the download is on its way
    release({ ok: true, events: [ev(1)], toUpload: [], state: undefined as never });
    expect(await run).toBe('dropped');
    expect(t.store.getSnapshot().events).toHaveLength(0);
    expect(t.h.getState().status).toBe('idle');
  });

  it('does not apply a download when the log on screen is not that member\'s', async () => {
    const t = await setup({ server: [ev(1)], user: 'member-1' });
    await t.store.useKey(slotKeyForUser('member-2'));
    expect(await t.h.run({ userId: 'member-1', isAnonymous: false })).toBe('dropped');
    expect(t.calls).toHaveLength(0);
    expect(t.store.getSnapshot().events).toHaveLength(0);
  });
});

describe('progress store replaceLog', () => {
  it('refuses another key and keeps events recorded in the meantime', async () => {
    const t = await setup({ server: [] });
    expect(t.store.replaceLog('other', [ev(1)])).toBe(false);
    t.store.record({ type: 'DailyGoalChanged', dailyGoalMinutes: 20 });
    expect(t.store.replaceLog(t.key, [ev(1)])).toBe(true);
    expect(t.store.getSnapshot().events).toHaveLength(2);
  });
});

async function until(fn: () => boolean) {
  for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 0));
  expect(fn()).toBe(true);
}
