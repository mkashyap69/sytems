import type { ApiClient, CallResult } from '@stackopolis/api-client';
import { describe, expect, it, vi } from 'vitest';
import { lazyApi } from './api';
import { PRO_MESSAGE, attempt, failureView, type Failed } from './failure';

const fail = (over: Partial<Failed> & { reason: Failed['reason'] }): Failed => ({ ok: false, ...over }) as Failed;

describe('failureView', () => {
  it('a guest is sent to sign in, in plain words', () => {
    expect(failureView(fail({ reason: 'guest' }))).toMatchObject({ kind: 'sign-in', message: expect.stringContaining('Sign in') });
    expect(failureView(fail({ reason: 'unauthorized' })).kind).toBe('sign-in');
  });
  it('offline and server trouble offer a retry, not a blame', () => {
    expect(failureView(fail({ reason: 'offline' })).kind).toBe('offline');
    expect(failureView(fail({ reason: 'server-error' })).kind).toBe('error');
  });
  it('402 pro_required becomes the friendly upsell, whatever the server wrote', () => {
    const v = failureView(fail({ reason: 'rejected', error: 'pro_required', message: 'x' }));
    expect(v).toEqual({ kind: 'upsell', message: PRO_MESSAGE, code: 'pro_required' });
    expect(v.message).toMatch(/free forever/);
  });
  it('a used-up AI allowance also leads to Plans', () => {
    expect(failureView(fail({ reason: 'quota-exceeded', error: 'quota_exceeded', message: 'Used today.' })).kind).toBe('upsell');
  });
  it('moderation refusals keep the server words, or fall back to ours', () => {
    expect(failureView(fail({ reason: 'rejected', error: 'link_not_allowed', message: 'Links and email addresses are not allowed here.' }))).toMatchObject({ kind: 'refused', message: 'Links and email addresses are not allowed here.', code: 'link_not_allowed' });
    expect(failureView(fail({ reason: 'rejected', error: 'language_not_allowed' })).message).toMatch(/friendly/);
    expect(failureView(fail({ reason: 'rejected', error: 'something_new' })).message).toBe('That was not accepted.');
  });
  it('not found says so', () => {
    expect(failureView(fail({ reason: 'not-found' })).message).toMatch(/could not find/);
  });
  it('never shows a machine code as the message', () => {
    for (const error of ['guild_full', 'no_such_code', 'team_plan_inactive', 'transfer_admin', 'already_reviewed']) {
      const m = failureView(fail({ reason: 'rejected', error })).message;
      expect(m).not.toContain('_');
      expect(m.length).toBeGreaterThan(10);
    }
  });
});

describe('attempt', () => {
  it('passes data through and turns failures into views', async () => {
    expect(await attempt(Promise.resolve<CallResult<number>>({ ok: true, data: 3 }))).toEqual({ ok: true, data: 3 });
    const r = await attempt(Promise.resolve<CallResult<number>>({ ok: false, reason: 'offline' }));
    expect(r).toMatchObject({ ok: false, failure: { kind: 'offline' } });
  });
});

describe('lazyApi', () => {
  it('forwards nested calls to the real client with the right this', async () => {
    const real = {
      tag: 'real',
      getEntitlements(this: { tag: string }) {
        return Promise.resolve({ ok: true, data: this.tag });
      },
      blueprints: { list: vi.fn(async () => ({ ok: true, data: ['a'] })) },
      friends: { request: vi.fn(async (code: string) => ({ ok: true, data: { status: 'pending', id: code } })) },
    };
    const api = lazyApi(async () => real as unknown as ApiClient);
    expect(await api.getEntitlements()).toEqual({ ok: true, data: 'real' });
    expect(await api.blueprints.list()).toEqual({ ok: true, data: ['a'] });
    expect(await api.friends.request('ABCD2345')).toMatchObject({ data: { id: 'ABCD2345' } });
    expect(real.friends.request).toHaveBeenCalledWith('ABCD2345');
  });
  it('answers guest when there is no client', async () => {
    const api = lazyApi(async () => null);
    expect(await api.blueprints.save({} as never)).toEqual({ ok: false, reason: 'guest' });
    expect(await api.report({ targetType: 'review', targetId: 'x' }, 'spam')).toEqual({ ok: false, reason: 'guest' });
  });
  it('is not mistaken for a promise', async () => {
    const api = lazyApi(async () => null);
    await expect(Promise.resolve(api.blueprints)).resolves.toBeDefined();
  });
});

describe('a fake client end to end', () => {
  it('shows a rejected link in a review in plain words, then accepts a valid one', async () => {
    const leave = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'rejected', error: 'link_not_allowed', message: 'Links and email addresses are not allowed here.' })
      .mockResolvedValueOnce({ ok: true, data: { id: 'r1' } });
    const api = lazyApi(async () => ({ reviews: { leave } }) as unknown as ApiClient);
    const ratings = { clarity: 4, scalability: 3, reliability: 5, cost: 2 };
    const first = await attempt(api.reviews.leave('req', { ratings, text: 'see http://spam.example' }));
    expect(first).toMatchObject({ ok: false, failure: { kind: 'refused', code: 'link_not_allowed' } });
    const second = await attempt(api.reviews.leave('req', { ratings, text: 'Cache the menu reads.' }));
    expect(second).toEqual({ ok: true, data: { id: 'r1' } });
  });
});
