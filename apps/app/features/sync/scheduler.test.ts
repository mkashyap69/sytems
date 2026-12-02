import { initialState, type GameEvent, type PlayerState } from '@stackopolis/game-core/core';
import { describe, expect, it, vi } from 'vitest';
import { createSyncScheduler, DEFAULT_INTERVAL_MS, type SyncClientLike, type Timers } from './scheduler';
import { serverDifferences } from './diff';
import { syncLabel } from './status';

const ev = (n: number): GameEvent => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, at: 1, type: 'SessionStarted' });

class FakeClient implements SyncClientLike {
  outbox: GameEvent[] = [];
  sent: string[] = [];
  next: 'ok' | 'offline' | 'unauthorized' | 'throw' = 'ok';
  flushes = 0;
  server: PlayerState = { ...initialState(), xp: 5 };
  async enqueue(e: GameEvent) {
    if (!this.outbox.some((x) => x.id === e.id) && !this.sent.includes(e.id)) this.outbox.push(e);
  }
  async pending() {
    return [...this.outbox];
  }
  async getState() {
    return this.server;
  }
  async flush() {
    this.flushes++;
    if (this.next === 'throw') throw new Error('boom');
    if (this.next !== 'ok') return { ok: false as const, reason: this.next, sent: 0, rejected: [] };
    const n = this.outbox.length;
    this.sent.push(...this.outbox.map((e) => e.id));
    this.outbox = [];
    return { ok: true as const, sent: n, rejected: [] };
  }
}

/** Manual clock and timers: advance() fires intervals that fall due. */
function fakeTime() {
  let t = 1_000_000;
  const tasks: { fn: () => void; ms: number; next: number; id: number }[] = [];
  let ids = 0;
  const timers: Timers = {
    setInterval(fn, ms) {
      const task = { fn, ms, next: t + ms, id: ++ids };
      tasks.push(task);
      return task.id;
    },
    clearInterval(h) {
      const i = tasks.findIndex((x) => x.id === h);
      if (i >= 0) tasks.splice(i, 1);
    },
  };
  return {
    now: () => t,
    timers,
    active: () => tasks.length,
    advance(ms: number) {
      const end = t + ms;
      for (;;) {
        const due = tasks.filter((x) => x.next <= end).sort((a, b) => a.next - b.next)[0];
        if (!due) break;
        t = due.next;
        due.next += due.ms;
        due.fn();
      }
      t = end;
    },
  };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('sync scheduler', () => {
  it('queues events without sending, and tracks the pending count', async () => {
    const client = new FakeClient();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    s.setSignedIn(true);
    await s.enqueue(ev(1), ev(2));
    expect(s.getStatus().pending).toBe(2);
    expect(client.flushes).toBe(0);
  });

  it('does not touch the network while there is no user (offline guest)', async () => {
    const client = new FakeClient();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    await s.enqueue(ev(1));
    expect(await s.trigger('start')).toBeNull();
    expect(client.flushes).toBe(0);
    expect(s.getStatus().pending).toBe(1);
  });

  it('flushes on a trigger, empties the outbox and records the time', async () => {
    const client = new FakeClient();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    s.setSignedIn(true);
    await s.enqueue(ev(1));
    await s.trigger('level');
    expect(client.sent).toEqual([ev(1).id]);
    expect(s.getStatus()).toMatchObject({ pending: 0, lastSyncedAt: time.now(), lastFailed: false, syncing: false });
  });

  it('flushes every few minutes while started, and stops when stopped', async () => {
    const client = new FakeClient();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    s.setSignedIn(true);
    s.start();
    s.start();
    expect(time.active()).toBe(1);
    time.advance(DEFAULT_INTERVAL_MS - 1);
    await settle();
    expect(client.flushes).toBe(0);
    time.advance(1);
    await settle();
    expect(client.flushes).toBe(1);
    time.advance(DEFAULT_INTERVAL_MS * 2);
    await settle();
    expect(client.flushes).toBe(3);
    s.stop();
    time.advance(DEFAULT_INTERVAL_MS * 5);
    await settle();
    expect(client.flushes).toBe(3);
  });

  it('keeps the outbox when offline, marks the failure, and does not resend after success', async () => {
    const client = new FakeClient();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    s.setSignedIn(true);
    await s.enqueue(ev(1));
    client.next = 'offline';
    await s.trigger('foreground');
    expect(s.getStatus()).toMatchObject({ pending: 1, lastFailed: true, lastSyncedAt: null });
    client.next = 'ok';
    await s.trigger('foreground');
    expect(client.sent).toEqual([ev(1).id]);
    await s.enqueue(ev(1)); // the same event again is not queued twice
    await s.trigger('interval');
    expect(client.sent).toEqual([ev(1).id]);
    expect(s.getStatus().lastFailed).toBe(false);
  });

  it('survives a client that throws', async () => {
    const client = new FakeClient();
    client.next = 'throw';
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    s.setSignedIn(true);
    await expect(s.trigger('start')).resolves.toBeNull();
    expect(s.getStatus()).toMatchObject({ lastFailed: true, syncing: false });
  });

  it('hands the server state to the diagnostics callback only after a successful flush', async () => {
    const client = new FakeClient();
    const seen = vi.fn();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers, onServerState: seen });
    s.setSignedIn(true);
    client.next = 'offline';
    await s.trigger('start');
    expect(seen).not.toHaveBeenCalled();
    client.next = 'ok';
    await s.trigger('start');
    expect(seen).toHaveBeenCalledWith(client.server);
  });

  it('notifies subscribers', async () => {
    const client = new FakeClient();
    const time = fakeTime();
    const s = createSyncScheduler({ client, now: time.now, timers: time.timers });
    const cb = vi.fn();
    const off = s.subscribe(cb);
    s.setSignedIn(true);
    expect(cb).toHaveBeenCalled();
    off();
    cb.mockClear();
    s.setSignedIn(false);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('syncLabel', () => {
  const base = { enabled: true, signedIn: true, pending: 0, lastSyncedAt: null, lastFailed: false, syncing: false };
  const T = 10 * 3_600_000;
  it('says Offline guest when sync is off or nobody is signed in', () => {
    expect(syncLabel({ ...base, enabled: false }, T)).toBe('Offline guest');
    expect(syncLabel({ ...base, signedIn: false, pending: 3 }, T)).toBe('Offline guest');
  });
  it('counts waiting changes', () => {
    expect(syncLabel({ ...base, pending: 1 }, T)).toBe('Waiting to sync 1 change');
    expect(syncLabel({ ...base, pending: 4, lastSyncedAt: T }, T)).toBe('Waiting to sync 4 changes');
  });
  it('shows how long ago it synced', () => {
    expect(syncLabel({ ...base, lastSyncedAt: T }, T + 20_000)).toBe('Synced just now');
    expect(syncLabel({ ...base, lastSyncedAt: T }, T + 2 * 60_000 + 5000)).toBe('Synced 2 min ago');
    expect(syncLabel({ ...base, lastSyncedAt: T }, T + 3 * 3_600_000)).toBe('Synced 3 hours ago');
    expect(syncLabel({ ...base, lastSyncedAt: T }, T + 49 * 3_600_000)).toBe('Synced 2 days ago');
    expect(syncLabel(base, T)).toBe('Not synced yet');
  });
});

describe('serverDifferences', () => {
  it('is empty when both agree and names xp and freezes when they differ', () => {
    const a = initialState();
    expect(serverDifferences(a, a, 0)).toEqual([]);
    expect(serverDifferences({ ...a, xp: 40 }, { ...a, xp: 30, freezes: 1 }, 0)).toEqual(['xp: local 40, server 30', 'freezes: local 0, server 1']);
  });
});
