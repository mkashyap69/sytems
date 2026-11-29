import { describe, expect, it, vi } from 'vitest';
import { createAccountController, type Flag, type SyncHooks } from './controller';
import { FakeAuth } from './fake';

function setup(opts: { service?: FakeAuth | null } = {}) {
  const service = opts.service === undefined ? new FakeAuth() : opts.service;
  let flag = false;
  const signedOut: Flag = { get: async () => flag, set: async (v) => void (flag = v) };
  const hooks = { setAccount: vi.fn(), upgraded: vi.fn() } satisfies SyncHooks;
  const c = createAccountController({ service, hooks, signedOut });
  return { c, service, hooks, flag: () => flag };
}

describe('account state machine', () => {
  it('without a provider the player is an offline guest and nothing is attached', async () => {
    const { c, hooks } = setup({ service: null });
    await c.start();
    expect(c.getState().status).toBe('off');
    await c.saveWithPassword('a@b.co', 'longenough');
    expect(c.getState().status).toBe('off');
    expect(hooks.setAccount).not.toHaveBeenCalled();
  });

  it('first launch signs in anonymously and attaches the guest', async () => {
    const { c, hooks } = setup();
    expect(c.getState().status).toBe('starting');
    await c.start();
    expect(c.getState()).toMatchObject({ status: 'guest', userId: 'user-1', email: null });
    expect(hooks.setAccount).toHaveBeenCalledOnce();
    expect(hooks.upgraded).not.toHaveBeenCalled();
  });

  it('a later launch restores the session instead of creating another guest', async () => {
    const { c, service } = setup();
    await c.start();
    const again = createAccountController({ service, hooks: { setAccount: vi.fn(), upgraded: vi.fn() }, signedOut: { get: async () => false, set: async () => {} } });
    await again.start();
    expect(again.getState().userId).toBe('user-1');
  });

  it('a failed first sign-in is unavailable, not a crash', async () => {
    const service = new FakeAuth();
    service.failNext = 'offline';
    const { c } = setup({ service });
    await c.start();
    expect(c.getState().status).toBe('unavailable');
  });

  it('email + password upgrades the guest, keeps the user id and triggers upgradeGuest', async () => {
    const { c, hooks } = setup();
    await c.start();
    await c.saveWithPassword('me@example.com', 'correct horse');
    expect(c.getState()).toMatchObject({ status: 'member', userId: 'user-1', email: 'me@example.com', error: null });
    expect(hooks.upgraded).toHaveBeenCalledOnce();
  });

  it('validates the email and password before calling the provider', async () => {
    const { c, hooks } = setup();
    await c.start();
    await c.saveWithPassword('nope', 'correct horse');
    expect(c.getState().error).toMatch(/valid email/);
    await c.saveWithPassword('me@example.com', 'short');
    expect(c.getState().error).toMatch(/at least 8/);
    expect(c.getState().status).toBe('guest');
    expect(hooks.upgraded).not.toHaveBeenCalled();
  });

  it('a magic link waits for the email, then upgrades when the session changes', async () => {
    const { c, service, hooks } = setup();
    await c.start();
    await c.saveWithMagicLink('me@example.com');
    expect(c.getState()).toMatchObject({ status: 'link-pending', email: 'me@example.com' });
    expect(hooks.upgraded).not.toHaveBeenCalled();
    await service!.confirmEmail();
    expect(c.getState()).toMatchObject({ status: 'member', userId: 'user-1' });
    expect(hooks.upgraded).toHaveBeenCalledOnce();
  });

  it('shows a provider error and returns to a usable state', async () => {
    const { c, service } = setup();
    await c.start();
    service!.failNext = 'Email rate limit exceeded';
    await c.saveWithMagicLink('me@example.com');
    expect(c.getState()).toMatchObject({ status: 'guest', busy: false, error: 'Email rate limit exceeded' });
  });

  it('sign out detaches sync, remembers it, and a restart does not create a new guest', async () => {
    const { c, hooks, service, flag } = setup();
    await c.start();
    await c.saveWithPassword('me@example.com', 'correct horse');
    await c.signOut();
    expect(c.getState()).toMatchObject({ status: 'signed-out', userId: null });
    expect(hooks.setAccount).toHaveBeenLastCalledWith(null);
    expect(flag()).toBe(true);
    const again = createAccountController({ service, hooks, signedOut: { get: async () => flag(), set: async () => {} } });
    await again.start();
    expect(again.getState().status).toBe('signed-out');
  });

  it('signs back in to the same user id with a password', async () => {
    const { c, hooks, flag } = setup();
    await c.start();
    await c.saveWithPassword('me@example.com', 'correct horse');
    await c.signOut();
    await c.signIn('me@example.com', 'wrong password');
    expect(c.getState()).toMatchObject({ status: 'signed-out', error: 'Wrong email or password.' });
    await c.signIn('me@example.com', 'correct horse');
    expect(c.getState()).toMatchObject({ status: 'member', userId: 'user-1' });
    expect(flag()).toBe(false);
    expect(hooks.upgraded).toHaveBeenCalledTimes(2);
  });

  it('continue as guest after signing out starts a fresh guest', async () => {
    const { c } = setup();
    await c.start();
    await c.signOut();
    await c.continueAsGuest();
    expect(c.getState()).toMatchObject({ status: 'guest', userId: 'user-2' });
  });

  it('ignores a second action while one is running', async () => {
    const { c } = setup();
    await c.start();
    const a = c.saveWithPassword('me@example.com', 'correct horse');
    const b = c.saveWithPassword('other@example.com', 'correct horse');
    await Promise.all([a, b]);
    expect(c.getState().email).toBe('me@example.com');
  });
});
