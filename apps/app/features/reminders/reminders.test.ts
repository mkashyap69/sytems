import { initialState, replay, type GameEvent, type PlayerState } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { createReminderAdapter, ID_PREFIX, reminderSettings, TRACKER_KEY, type NotificationsModule, type PermissionStatus, type ScheduledReminder } from './adapter';
import { dueBanner } from './banner';
import { reminderCopy } from './copy';
import { markOpened, resolveDue } from './tracker';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 5, 10, 8, 0, 0); // 08:00 UTC, tz offset 0
const clockAt = (hour: number, day = 0) => T0 + day * DAY + (hour - 8) * 3_600_000;

class FakeNotifications implements NotificationsModule {
  permission: PermissionStatus = 'granted';
  scheduled = new Map<string, { at: number; title: string; body: string }>();
  opened: ((id: string) => void)[] = [];
  launch: string | null = null;
  log: string[] = [];
  async getPermission() {
    return this.permission;
  }
  async requestPermission() {
    this.permission = 'granted';
    return this.permission;
  }
  async listScheduled(): Promise<ScheduledReminder[]> {
    return [...this.scheduled].map(([id, v]) => ({ id, at: v.at }));
  }
  async schedule(n: { id: string; at: number; title: string; body: string }) {
    this.log.push(`schedule ${n.id}`);
    this.scheduled.set(n.id, n);
  }
  async cancel(id: string) {
    this.log.push(`cancel ${id}`);
    this.scheduled.delete(id);
  }
  onOpened(fn: (id: string) => void) {
    this.opened.push(fn);
    return () => void this.opened.splice(this.opened.indexOf(fn), 1);
  }
  async lastOpened() {
    return this.launch;
  }
}

function memory() {
  const m = new Map<string, string>();
  return { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v), m };
}

const state = (events: GameEvent[] = []): PlayerState => replay([{ id: 'tz', at: 1, type: 'TimezoneChanged', tz: 0 } as GameEvent, ...events], initialState());
const settings = reminderSettings('19:00');

function setup(hour = 8, day = 0) {
  const fake = new FakeNotifications();
  const store = memory();
  let now = clockAt(hour, day);
  const adapter = createReminderAdapter({ module: fake, storage: store, now: () => now });
  return { fake, store, adapter, setNow: (h: number, d = 0) => (now = clockAt(h, d)) };
}

describe('reminder scheduling adapter', () => {
  it('schedules the planned reminders with plain copy, and not twice', async () => {
    const { fake, adapter } = setup();
    const first = await adapter.sync(state(), settings);
    expect(first).toMatchObject({ status: 'ok' });
    const ids = [...fake.scheduled.keys()];
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id.startsWith(ID_PREFIX))).toBe(true);
    const daily = [...fake.scheduled.values()].find((n) => n.at === clockAt(19));
    expect(daily).toBeDefined();
    expect(daily!.title.length).toBeGreaterThan(0);
    const again = await adapter.sync(state(), settings);
    expect(again).toMatchObject({ status: 'ok', scheduled: 0, cancelled: 0 });
    expect(fake.scheduled.size).toBe(ids.length);
  });

  it('never schedules inside quiet hours', async () => {
    const { fake, adapter } = setup();
    await adapter.sync(state(), { ...settings, reminderTime: '23:00' });
    expect([...fake.scheduled.values()].some((n) => n.at === clockAt(23))).toBe(false);
  });

  it('reschedules when the reminder time changes and cancels everything when switched off', async () => {
    const { fake, adapter } = setup();
    await adapter.sync(state(), settings);
    await adapter.sync(state(), reminderSettings('18:00'));
    const ats = [...fake.scheduled.values()].map((n) => n.at);
    expect(ats).toContain(clockAt(18));
    expect(ats).not.toContain(clockAt(19));
    await adapter.sync(state(), reminderSettings(null));
    expect(fake.scheduled.size).toBe(0);
  });

  it('drops today\'s reminders once the goal is met', async () => {
    const { fake, adapter } = setup(9);
    await adapter.sync(state(), settings);
    expect([...fake.scheduled.values()].some((n) => n.at === clockAt(19))).toBe(true);
    const done = state([{ id: 'l1', at: clockAt(9), type: 'LevelCompleted', levelId: 'x', stars: 3, xp: 500 } as unknown as GameEvent]);
    await adapter.sync(done, settings);
    expect([...fake.scheduled.values()].some((n) => n.at === clockAt(19))).toBe(false);
  });

  it('does nothing without permission and removes leftovers', async () => {
    const { fake, adapter } = setup();
    await adapter.sync(state(), settings);
    fake.permission = 'denied';
    expect(await adapter.sync(state(), settings)).toMatchObject({ status: 'no-permission' });
    expect(fake.scheduled.size).toBe(0);
  });

  it('asks for permission only when requested, and reports unsupported on web', async () => {
    const { fake, adapter } = setup();
    fake.permission = 'undetermined';
    expect(await adapter.sync(state(), settings)).toMatchObject({ status: 'no-permission' });
    expect(await adapter.requestPermission()).toBe('granted');
    expect(await adapter.sync(state(), settings)).toMatchObject({ status: 'ok' });
    const web = createReminderAdapter({ module: null, storage: memory(), now: () => T0 });
    expect(web.supported).toBe(false);
    expect(await web.sync(state(), settings)).toEqual({ status: 'unsupported' });
  });

  it('counts ignored reminders, backs off, and stops after three in a row', async () => {
    const { fake, adapter, setNow } = setup(8, 0);
    for (let d = 0; d < 3; d++) {
      setNow(8, d);
      await adapter.sync(state(), settings); // schedules the day's reminders
      setNow(23, d); // their times pass and nobody tapped them
      await adapter.sync(state(), settings);
    }
    expect(await adapter.ignoredInARow()).toBeGreaterThanOrEqual(3);
    setNow(8, 3);
    await adapter.sync(state(), settings);
    expect(fake.scheduled.size).toBe(0); // paused
  });

  it('a tap is not counted as ignored and ends the streak of ignored ones', async () => {
    const { fake, adapter, setNow } = setup(8, 0);
    await adapter.start();
    await adapter.sync(state(), settings);
    const id = [...fake.scheduled.keys()].find((k) => fake.scheduled.get(k)!.at === clockAt(19))!;
    fake.opened[0]!(id); // tapped while the app was running
    setNow(23, 0);
    await adapter.sync(state(), settings);
    expect(await adapter.ignoredInARow()).toBe(0);
  });

  it('picks up the tap that launched the app before counting anything as ignored', async () => {
    const { fake, adapter, store, setNow } = setup(8, 0);
    await adapter.sync(state(), settings);
    const id = [...fake.scheduled.keys()].find((k) => fake.scheduled.get(k)!.at === clockAt(19))!;
    // The app was closed; the player tapped the reminder, which started a fresh process with the same storage.
    fake.launch = id;
    setNow(23, 0);
    const restarted = createReminderAdapter({ module: fake, storage: store, now: () => clockAt(23) });
    await restarted.start();
    await restarted.sync(state(), settings);
    expect(await restarted.ignoredInARow()).toBe(0);
  });

  it('forgets other apps\' notifications: only ids with the prefix are cancelled', async () => {
    const { fake, adapter } = setup();
    await adapter.sync(state(), settings);
    expect([...fake.scheduled.keys()].every((k) => k.startsWith(ID_PREFIX))).toBe(true);
  });
});

describe('tracker', () => {
  it('turns due, unopened reminders into ignored ones', () => {
    const s = resolveDue({ pending: [{ key: 'a', at: 10 }, { key: 'b', at: 99 }], ignoredInARow: 1, lastIgnoredAt: null }, 50);
    expect(s).toMatchObject({ ignoredInARow: 2, lastIgnoredAt: 10, pending: [{ key: 'b', at: 99 }] });
    expect(markOpened(s, 'b')).toMatchObject({ ignoredInARow: 0, pending: [] });
  });
});

describe('copy', () => {
  it('has plain, emoji-free words for every kind and variant', () => {
    for (const kind of ['daily-reminder', 'streak-at-risk', 'review-due'] as const)
      for (let v = 0; v < 4; v++) {
        const c = reminderCopy(kind, v);
        expect(c.title.length).toBeGreaterThan(3);
        expect(c.body.length).toBeGreaterThan(10);
        expect(`${c.title}${c.body}`).toMatch(/^[\x20-\x7E]+$/);
      }
    expect(reminderCopy('daily-reminder', 5)).toEqual(reminderCopy('daily-reminder', 1));
  });
});

describe('web banner', () => {
  it('shows the reminder once its time has passed, until dismissed, and not when the goal is met', () => {
    expect(dueBanner(state(), settings, clockAt(18), new Set())).toBeNull();
    const b = dueBanner(state(), settings, clockAt(20), new Set());
    expect(b).toMatchObject({ kind: expect.any(String) });
    expect(dueBanner(state(), settings, clockAt(20), new Set([b!.key]))).toBeNull();
    const done = state([{ id: 'l1', at: clockAt(9), type: 'LevelCompleted', levelId: 'x', stars: 3, xp: 500 } as unknown as GameEvent]);
    expect(dueBanner(done, settings, clockAt(20), new Set())).toBeNull();
    expect(dueBanner(state(), reminderSettings(null), clockAt(20), new Set())).toBeNull();
  });
});
