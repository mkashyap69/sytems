import type { Account, FlushResult, GameEvent, HydrateResult } from '@stackopolis/api-client';
import { initialState } from '@stackopolis/game-core/core';
import { describe, expect, it } from 'vitest';
import { createAccountController } from '../account/controller';
import { FakeAuth } from '../account/fake';
import { createClientSwitcher, type UserClient } from './switcher';

class FakeClient implements UserClient {
  outbox: GameEvent[] = [];
  account: Account | null = null;
  flushedAs: string[] = [];
  constructor(readonly userId: string) {}
  async enqueue(e: GameEvent) {
    if (!this.outbox.some((x) => x.id === e.id)) this.outbox.push(e);
  }
  async flush(): Promise<FlushResult> {
    if (!this.account) return { ok: false, reason: 'guest', sent: 0, rejected: [] };
    this.flushedAs.push(await this.account.getToken());
    const sent = this.outbox.length;
    this.outbox = [];
    return { ok: true, sent, rejected: [] };
  }
  async pending() {
    return [...this.outbox];
  }
  async getState() {
    return initialState();
  }
  setAccount(a: Account | null) {
    this.account = a;
  }
  async upgradeGuest(a: Account) {
    this.account = a;
    return this.flush();
  }
  async rejected() {
    return [];
  }
  hydrated: string[][] = [];
  async hydrate(local: readonly GameEvent[]): Promise<HydrateResult> {
    this.hydrated.push(local.map((e) => e.id));
    return { ok: true, events: [...local], toUpload: [], state: initialState() };
  }
}
const ev = (id: string) => ({ id, at: 1, type: 'TimezoneChanged', tz: 0 }) as GameEvent;
const acct = (userId: string): Account => ({ userId, getToken: async () => `tok.${userId}` });

describe('client switcher', () => {
  it('keeps one outbox per user and flushes only the active one', async () => {
    const made: Record<string, FakeClient> = {};
    const s = createClientSwitcher((u) => (made[u] = new FakeClient(u)));
    s.use(acct('a'));
    await s.client.enqueue(ev('e1'));
    s.use(acct('b'));
    await s.client.enqueue(ev('e2'));
    await s.client.flush();
    expect(made.b!.flushedAs).toEqual(['tok.b']);
    expect(made.a!.outbox.map((e) => e.id)).toEqual(['e1']); // A's event waits for A
    expect(made.a!.flushedAs).toEqual([]);

    s.use(acct('a'));
    await s.client.flush();
    expect(made.a!.flushedAs).toEqual(['tok.a']);
    expect(made.b!.outbox).toEqual([]);
  });

  it('is inert while nobody is signed in, and detaches the previous user', async () => {
    const made: Record<string, FakeClient> = {};
    const s = createClientSwitcher((u) => (made[u] = new FakeClient(u)));
    s.use(acct('a'));
    s.use(null);
    expect(made.a!.account).toBeNull(); // a stale flush on A's client has no account to send as
    await s.client.enqueue(ev('lost'));
    expect(await s.client.pending()).toEqual([]);
    expect(await s.client.flush()).toMatchObject({ ok: false, reason: 'guest' });
    expect(made.a!.outbox).toEqual([]);
  });
});

describe('client switcher hydrate', () => {
  it('downloads only for the active user: another user, or nobody, gets no request', async () => {
    const made: Record<string, FakeClient> = {};
    const s = createClientSwitcher((u) => (made[u] = new FakeClient(u)));
    s.use(acct('a'));
    expect(await s.hydrate('a', [ev('e1')])).toMatchObject({ ok: true });
    expect(made.a!.hydrated).toEqual([['e1']]);
    expect(await s.hydrate('b', [ev('e2')])).toMatchObject({ ok: false, reason: 'guest' });
    s.use(null);
    expect(await s.hydrate('a', [])).toMatchObject({ ok: false, reason: 'guest' });
    expect(made.a!.hydrated).toHaveLength(1);
  });
});

describe('account tokens', () => {
  it('a token from an older account fails once the device signed in as someone else', async () => {
    const auth = new FakeAuth(undefined, (() => { let n = 0; return () => `u${++n}`; })());
    const accounts: { userId: string; getToken(): Promise<string> }[] = [];
    const c = createAccountController({
      service: auth,
      signedOut: { get: async () => false, set: async () => {} },
      hooks: { setAccount: (a) => void (a && accounts.push(a)), upgraded: () => {} },
    });
    await c.start();
    await c.saveWithPassword('x@example.com', 'password-1');
    await c.signOut();
    await c.continueAsGuest();
    const [first, , latest] = accounts;
    expect(await latest!.getToken()).toBe('fake.u2');
    await expect(first!.getToken()).rejects.toThrow(/changed/);
  });
});
