import { describe, expect, it, vi } from 'vitest';
import { createAiApi, READY_WAIT_MS, type AiApi } from './api';

const fake = (): AiApi => ({
  getEntitlements: vi.fn(async () => ({ ok: true as const, data: { plan: 'free' } as never })),
  interview: {
    start: vi.fn(async () => ({ ok: true as const, data: { status: 'ok', sessionId: 's', door: 'clarify', reply: 'hi', maxTurns: 40 } as never })),
    turn: vi.fn(async () => ({ ok: false as const, reason: 'offline' as const })),
    finish: vi.fn(async () => ({ ok: false as const, reason: 'offline' as const })),
  },
});

describe('createAiApi', () => {
  it('answers guest for every call when nobody is signed in', async () => {
    const api = createAiApi(() => null);
    expect(await api.getEntitlements()).toEqual({ ok: false, reason: 'guest' });
    expect(await api.interview.start('url-shortener')).toEqual({ ok: false, reason: 'guest' });
    expect(await api.interview.turn('s', 'hi')).toEqual({ ok: false, reason: 'guest' });
    expect(await api.interview.finish('s')).toEqual({ ok: false, reason: 'guest' });
  });

  it('passes calls through to the signed-in client', async () => {
    const c = fake();
    const api = createAiApi(() => c);
    await api.interview.start('url-shortener');
    await api.interview.turn('s1', 'hello');
    expect(c.interview.start).toHaveBeenCalledWith('url-shortener');
    expect(c.interview.turn).toHaveBeenCalledWith('s1', 'hello');
    expect((await api.getEntitlements()).ok).toBe(true);
  });

  it('a call made while the account is still being restored waits for it', async () => {
    const c = fake();
    let client: AiApi | null = null;
    let done!: () => void;
    const ready = new Promise<void>((r) => (done = r));
    const api = createAiApi(() => client, () => ready);
    const pending = api.getEntitlements();
    client = c; // the account comes back
    done();
    expect((await pending).ok).toBe(true);
  });

  it('gives up waiting after the limit and treats the player as a guest', async () => {
    vi.useFakeTimers();
    try {
      const api = createAiApi(() => null, () => new Promise(() => {}));
      const pending = api.getEntitlements();
      await vi.advanceTimersByTimeAsync(READY_WAIT_MS + 1);
      expect(await pending).toEqual({ ok: false, reason: 'guest' });
    } finally {
      vi.useRealTimers();
    }
  });
});
