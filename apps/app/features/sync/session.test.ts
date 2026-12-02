// The whole account-switch rule, end to end without a browser: fake auth, in-memory storage, the real account
// controller, progress store, scheduler and API client, and a fake server that records who sent what.
import { ApiClient, MemoryStorage, type GameEvent } from '@stackopolis/api-client';
import { initialState, replay } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { createAccountController } from '../account/controller';
import { FakeAuth, userIdFromFakeToken } from '../account/fake';
import { createProfileSlots, GUEST_SLOT_KEY, slotKeyForUser } from '../progress/namespace';
import { createProgressStore } from '../progress/store';
import { createSyncScheduler } from './scheduler';
import { createSessionSync } from './session';
import { createClientSwitcher } from './switcher';

function world() {
  const disk = new MemoryStorage();
  const sent: { userId: string; ids: string[] }[] = [];
  const serverSeen = new Map<string, Set<string>>();
  const serverLog = new Map<string, GameEvent[]>(); // per user, like the real server's event table
  let n = 0;
  const fetchFake = (async (_url: string, init: { headers: Record<string, string>; body: string }) => {
    const userId = userIdFromFakeToken(init.headers.authorization ?? null) ?? 'nobody';
    const events = (JSON.parse(init.body) as { events: GameEvent[] }).events;
    sent.push({ userId, ids: events.map((e) => e.id) });
    const seen = serverSeen.get(userId) ?? new Set<string>();
    serverSeen.set(userId, seen);
    const accepted: string[] = [];
    const duplicate: string[] = [];
    for (const e of events) (seen.has(e.id) ? duplicate : accepted).push(e.id);
    for (const e of events) seen.add(e.id);
    serverLog.set(userId, [...(serverLog.get(userId) ?? []), ...events.filter((e) => accepted.includes(e.id))]);
    return { status: 200, json: async () => ({ accepted, duplicate, rejected: [], state: replay(serverLog.get(userId) ?? [], initialState()), serverTime: 0 }) };
  }) as unknown as typeof fetch;

  const auth = new FakeAuth(disk, () => `user-${++n}`);
  const slotsRef: { current: ReturnType<typeof createProfileSlots> | null } = { current: null };
  let ids = 0;
  const store = createProgressStore({ storage: disk, now: () => 5_000, newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`, resolveKey: () => slotsRef.current!.activeKey() });
  const slots = createProfileSlots({ storage: disk, store });
  slotsRef.current = slots;
  const switcher = createClientSwitcher(
    (userId) => new ApiClient({ baseUrl: 'http://x', storage: disk, namespace: `stackopolis.sync.${userId}`, fetch: fetchFake, maxRetries: 0 }),
  );
  const scheduler = createSyncScheduler({ client: switcher.client, now: () => 0, timers: { setInterval: () => 0, clearInterval: () => {} } });
  const session = createSessionSync({ slots, switcher, events: () => store.getSnapshot().events, scheduler });
  const account = createAccountController({
    service: auth,
    signedOut: { get: async () => (await disk.getItem('signedOut')) === '1', set: async (v) => (v ? disk.setItem('signedOut', '1') : disk.removeItem('signedOut')) },
    hooks: {
      async setAccount(acc) {
        await session.select(acc);
        if (acc) await scheduler.trigger('account');
      },
      async upgraded(acc) {
        await session.settled();
        await switcher.upgradeGuest(acc);
        await scheduler.trigger('account');
      },
    },
  });
  // Every recorded event goes to the active user's outbox, like the app's bridge.
  const record = (levelId: string, xp: number) => {
    const e = store.record({ type: 'LevelCompleted', levelId, stars: 3, xp, conceptIds: [] });
    void scheduler.enqueue(e);
    return e;
  };
  const settle = async () => {
    await session.settled();
    await scheduler.trigger('manual');
  };
  return { disk, sent, auth, store, account, record, settle, xp: () => store.getSnapshot().state.xp, sentBy: (u: string) => sent.filter((p) => p.userId === u).flatMap((p) => p.ids) };
}

describe('switching accounts on one device', () => {
  it('guest plays, signs in to existing account B, B does not see the guest XP, and the guest comes back after signing out', async () => {
    const w = world();
    await w.store.load();

    // Account B exists already: made on this device earlier, then signed out (a different "guest" session).
    await w.account.start();
    const bUser = w.account.getState().userId!;
    await w.account.saveWithPassword('b@example.com', 'password-b-1');
    const bEvent = w.record('w0.b-level', 70);
    await w.settle();
    expect(w.xp()).toBe(70);
    await w.account.signOut();
    expect(w.xp()).toBe(0); // signed out shows the (empty) guest log, not B's
    await w.account.continueAsGuest();
    const guestUser = w.account.getState().userId!;
    expect(guestUser).not.toBe(bUser);

    // The guest plays.
    const g = w.record('w0.guest-level', 40);
    await w.settle();
    expect(w.xp()).toBe(40);
    expect(w.sentBy(guestUser)).toEqual([g.id]);

    // Sign in to B.
    await w.account.signOut();
    await w.account.signIn('b@example.com', 'password-b-1');
    await w.settle();
    expect(w.account.getState()).toMatchObject({ status: 'member', userId: bUser });
    expect(w.xp()).toBe(70); // B's progress only
    expect(w.store.getSnapshot().events.map((e) => e.id)).toEqual(expect.arrayContaining([bEvent.id]));
    expect(w.store.getSnapshot().events.some((e) => e.id === g.id)).toBe(false);
    expect(w.sentBy(bUser)).not.toContain(g.id); // the guest's event never went out as B

    // Sign out, continue as guest: the guest progress is back and still the guest's.
    await w.account.signOut();
    await w.account.continueAsGuest();
    await w.settle();
    expect(w.xp()).toBe(40);
    const guest2 = w.account.getState().userId!;
    expect(w.sentBy(guest2)).toContain(g.id); // re-sent under the new anonymous user, never under B
    expect(w.sentBy(bUser)).not.toContain(g.id);
    expect(w.sentBy(guestUser).includes(bEvent.id) || w.sentBy(guest2).includes(bEvent.id)).toBe(false);
  });

  it('a guest upgrading to a new account keeps its log and sends nothing twice', async () => {
    const w = world();
    await w.store.load();
    await w.account.start();
    const id = w.account.getState().userId!;
    const e = w.record('w0.first', 40);
    await w.settle();
    expect(w.sentBy(id)).toEqual([e.id]);

    await w.account.saveWithPassword('new@example.com', 'password-new-1');
    await w.settle();
    expect(w.account.getState()).toMatchObject({ status: 'member', userId: id });
    expect(w.xp()).toBe(40);
    expect(w.store.currentKey()).toBe(slotKeyForUser(id));
    expect(w.sentBy(id)).toEqual([e.id]); // already on the server: not sent again
    expect(JSON.parse((await w.disk.getItem(GUEST_SLOT_KEY)) ?? '[]')).toEqual([]);
  });

  it('events recorded as one account are never sent as another, even by a stale client', async () => {
    const w = world();
    await w.store.load();
    await w.account.start();
    const a = w.account.getState().userId!;
    await w.account.saveWithPassword('a@example.com', 'password-a-1');
    await w.settle();
    w.record('w0.a', 10);
    // Sign out and in as someone else before A's event is flushed.
    await w.account.signOut();
    await w.account.continueAsGuest();
    await w.settle();
    const guest = w.account.getState().userId!;
    expect(w.sentBy(guest)).toEqual([]); // A's pending event is not the guest's
    // A's old client holds A's account: asking it for a token while the session is the guest's must fail.
    await w.auth.getSession();
    expect(w.sentBy(a).length).toBeLessThanOrEqual(1);
    expect(w.xp()).toBe(0);
  });
});
