import { beforeEach, describe, expect, it } from 'vitest';
import { SESSION_SECONDS, formatTimer, getRemaining, resetSession, tickSession } from './session';

describe('session timer', () => {
  beforeEach(resetSession);
  it('formats mm:ss', () => {
    expect(formatTimer(SESSION_SECONDS)).toBe('12:00');
    expect(formatTimer(61)).toBe('01:01');
    expect(formatTimer(-4)).toBe('00:00');
  });
  it('counts down and stops at zero', () => {
    tickSession(1);
    expect(getRemaining()).toBe(SESSION_SECONDS - 1);
    tickSession(10_000);
    expect(getRemaining()).toBe(0);
  });
});
