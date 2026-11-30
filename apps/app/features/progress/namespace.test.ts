import { describe, expect, it } from 'vitest';
import { createProfileSlots, GUEST_SLOT_KEY, GUEST_USER_KEY, slotKeyForUser } from './namespace';
import { createProgressStore, saltKeyFor } from './store';

function setup(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  const storage = {
    getItem: async (k: string) => data[k] ?? null,
    setItem: async (k: string, v: string) => void (data[k] = v),
    removeItem: async (k: string) => void delete data[k],
  };
  let slotsRef: ReturnType<typeof createProfileSlots> | null = null;
  const store = createProgressStore({ storage, now: () => 1_000_000, rand: () => 0.5, resolveKey: () => slotsRef!.activeKey() });
  const slots = createProfileSlots({ storage, store });
  slotsRef = slots;
  const xp = () => store.getSnapshot().state.xp;
  const finish = (levelId: string, xpGain: number) => store.record({ type: 'LevelCompleted', levelId, stars: 3, xp: xpGain, conceptIds: [] });
  return { data, store, slots, xp, finish };
}

const GUEST = { userId: 'guest-1', isAnonymous: true };
const B = { userId: 'user-b', isAnonymous: false };

describe('per-user local logs', () => {
  it('a guest signing in to a different existing account sees that account, not the guest', async () => {
    const t = setup({ [slotKeyForUser('user-b')]: JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', at: 5, type: 'LevelCompleted', levelId: 'w0.b', stars: 3, xp: 70, conceptIds: [] }]) });
    await t.store.load();
    await t.slots.select(GUEST);
    t.finish('w0.guest', 40);
    expect(t.xp()).toBe(40);

    const r = await t.slots.select(B);
    expect(r.change).toBe('member');
    expect(t.xp()).toBe(70); // B's own log
    expect(t.store.currentKey()).toBe(slotKeyForUser('user-b'));
    // the guest's log is still in storage, untouched
    expect(JSON.parse(t.data[GUEST_SLOT_KEY]!)).toHaveLength(1);
  });

  it('a new account on this device starts empty and never inherits the guest log', async () => {
    const t = setup();
    await t.store.load();
    await t.slots.select(GUEST);
    t.finish('w0.guest', 40);
    await t.slots.select({ userId: 'user-new', isAnonymous: false });
    expect(t.xp()).toBe(0);
    expect(t.store.getSnapshot().events).toEqual([]);
    expect(t.data[GUEST_USER_KEY]).toBe('guest-1'); // still recorded: the guest slot belongs to the guest
  });

  it('signing out goes back to the guest log; the account log is kept for next time', async () => {
    const t = setup();
    await t.store.load();
    await t.slots.select(GUEST);
    t.finish('w0.guest', 40);
    await t.slots.select(B);
    t.finish('w0.b', 25);
    expect(t.xp()).toBe(25);

    await t.slots.select(null);
    expect(t.xp()).toBe(40);
    await t.slots.select({ userId: 'guest-2', isAnonymous: true }); // continue as a fresh anonymous guest
    expect(t.xp()).toBe(40);
    expect(t.data[GUEST_USER_KEY]).toBe('guest-2');
    await t.slots.select(B);
    expect(t.xp()).toBe(25);
  });

  it('a guest upgrading to a brand-new account (same user id) keeps its log', async () => {
    const t = setup();
    await t.store.load();
    await t.slots.select(GUEST);
    t.finish('w0.guest', 40);
    const r = await t.slots.select({ userId: 'guest-1', isAnonymous: false });
    expect(r.change).toBe('upgraded');
    expect(t.xp()).toBe(40);
    expect(t.store.currentKey()).toBe(slotKeyForUser('guest-1'));
    // the guest slot is empty now, so signing out and continuing starts a clean guest
    await t.slots.select(null);
    expect(t.xp()).toBe(0);
    expect(t.data[GUEST_USER_KEY]).toBeUndefined();
  });

  it('an upgrade keeps the event ids and the salt, so a name stays one event', async () => {
    const t = setup();
    await t.store.load();
    await t.slots.select(GUEST);
    const first = t.store.record({ name: 'onboarding-completed', type: 'OnboardingCompleted', dailyGoalMinutes: 10 });
    await t.store.flush();
    const salt = t.data[saltKeyFor(GUEST_SLOT_KEY)];
    expect(salt).toBeTruthy();
    await t.slots.select({ userId: 'guest-1', isAnonymous: false });
    expect(t.data[saltKeyFor(slotKeyForUser('guest-1'))]).toBe(salt);
    const again = t.store.record({ name: 'onboarding-completed', type: 'OnboardingCompleted', dailyGoalMinutes: 10 });
    expect(again.id).toBe(first.id);
    expect(t.store.getSnapshot().events.map((e) => e.id)).toEqual([first.id]);
  });

  it('a log from before slots existed goes to the first account that signs in', async () => {
    const legacy = JSON.stringify([{ id: '22222222-2222-4222-8222-222222222222', at: 5, type: 'LevelCompleted', levelId: 'w0.old', stars: 3, xp: 55, conceptIds: [] }]);
    const t = setup({ [GUEST_SLOT_KEY]: legacy });
    await t.store.load();
    expect(t.xp()).toBe(55);
    const r = await t.slots.select(B);
    expect(r.change).toBe('upgraded');
    expect(t.xp()).toBe(55);
    // later launches (record cleared, slot exists) do not adopt again
    await t.slots.select(null);
    expect(t.xp()).toBe(0);
    expect((await t.slots.select(B)).change).toBe('member');
    expect(t.xp()).toBe(55);
  });

  it('a restart reopens the log that was on screen last, before the session is known', async () => {
    const t = setup();
    await t.store.load();
    await t.slots.select(GUEST);
    t.finish('w0.guest', 40);
    await t.slots.select(B);
    t.finish('w0.b', 25);
    await t.store.flush();

    const again = setup(t.data);
    await again.store.load();
    expect(again.xp()).toBe(25);
    expect(again.store.currentKey()).toBe(slotKeyForUser('user-b'));
  });

  it('does not lose events written just before a switch', async () => {
    const t = setup();
    await t.store.load();
    await t.slots.select(GUEST);
    t.finish('w0.guest', 40);
    await t.slots.select(B); // no flush by the caller
    expect(JSON.parse(t.data[GUEST_SLOT_KEY]!)).toHaveLength(1);
    expect(t.data[slotKeyForUser('user-b')] ?? '[]').toBe('[]');
  });
});
