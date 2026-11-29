import { describe, expect, it, vi } from 'vitest';
import { parseConsent } from './consent';
import { createTelemetry, noopTelemetry } from './create';
import { sanitizeProps, sanitizeScreen, scrubText } from './sanitize';
import type { TelemetryBackend } from './types';

function backend() {
  return { track: vi.fn(), screen: vi.fn(), captureError: vi.fn() } satisfies TelemetryBackend;
}

describe('no-op telemetry', () => {
  it('does nothing and never throws', () => {
    expect(() => {
      noopTelemetry.track('level_started', { level_id: 'w0.x' });
      noopTelemetry.screen('profile');
      noopTelemetry.captureError(new Error('x'));
    }).not.toThrow();
  });
});

describe('consent', () => {
  it('is on by default and off only when stored as off', () => {
    expect(parseConsent(null)).toBe(true);
    expect(parseConsent('on')).toBe(true);
    expect(parseConsent('off')).toBe(false);
  });

  it('analytics stop when the player opts out, crash reports keep going', () => {
    const b = backend();
    let on = true;
    const t = createTelemetry({ backends: [b], shareUsage: () => on });
    t.track('level_started', { level_id: 'w0.x' });
    t.screen('profile');
    expect(b.track).toHaveBeenCalledWith('level_started', { level_id: 'w0.x' });
    expect(b.screen).toHaveBeenCalledWith('profile');
    on = false;
    t.track('level_completed', { stars: 3 });
    t.screen('path');
    expect(b.track).toHaveBeenCalledTimes(1);
    expect(b.screen).toHaveBeenCalledTimes(1);
    t.captureError(new Error('boom'));
    expect(b.captureError).toHaveBeenCalledTimes(1);
  });

  it('holds analytics until the stored choice is known, so an opt-out is honoured from the first event', async () => {
    const b = backend();
    let on = true;
    let release!: () => void;
    const ready = new Promise<void>((r) => (release = r));
    const t = createTelemetry({ backends: [b], shareUsage: () => on, ready });
    t.track('onboarding_step', { step: 'hook' });
    expect(b.track).not.toHaveBeenCalled();
    on = false;
    release();
    await ready;
    expect(b.track).not.toHaveBeenCalled();
  });

  it('sends held events when consent turns out to be on', async () => {
    const b = backend();
    const ready = Promise.resolve();
    const t = createTelemetry({ backends: [b], shareUsage: () => true, ready });
    t.track('onboarding_step', { step: 'hook' });
    await ready;
    await Promise.resolve();
    expect(b.track).toHaveBeenCalledOnce();
  });

  it('a failing vendor never breaks the app', () => {
    const t = createTelemetry({ backends: [{ track: () => { throw new Error('vendor down'); } }], shareUsage: () => true });
    expect(() => t.track('level_started')).not.toThrow();
  });
});

describe('no personal data', () => {
  it('keeps ids, numbers and booleans; drops emails, free text and sensitive keys', () => {
    expect(
      sanitizeProps({
        level_id: 'w0.order-slip',
        stars: 3,
        correct: true,
        email: 'me@example.com',
        note: 'I think the cache is a shelf',
        contact: 'me@example.com',
        user_name: 'abc',
        answer_text: 'x',
        'Bad Key': 'x',
        nested: { a: 1 },
        nan: Number.NaN,
      }),
    ).toEqual({ level_id: 'w0.order-slip', stars: 3, correct: true });
  });
  it('rounds numbers and rejects odd screen names', () => {
    expect(sanitizeProps({ minutes: 1.23456 })).toEqual({ minutes: 1.23 });
    expect(sanitizeScreen('level/[id]')).toBe('level/[id]');
    expect(sanitizeScreen('me@example.com')).toBeNull();
    expect(sanitizeScreen('has space')).toBeNull();
  });
  it('masks emails in error text and caps length', () => {
    expect(scrubText('failed for me@example.com today')).toBe('failed for [email] today');
    expect(scrubText('x'.repeat(1000)).length).toBe(300);
  });
  it('sanitizes what reaches a vendor', () => {
    const b = backend();
    const t = createTelemetry({ backends: [b], shareUsage: () => true });
    t.track('account_upgrade_started', { method: 'password', email: 'me@example.com' });
    expect(b.track).toHaveBeenCalledWith('account_upgrade_started', { method: 'password' });
    t.captureError(new Error('bad input me@example.com'), { where: 'profile', email: 'me@example.com' });
    expect(b.captureError.mock.calls[0]![0]).toBe('bad input [email]');
    expect(b.captureError.mock.calls[0]![3]).toEqual({ where: 'profile' });
  });
});
