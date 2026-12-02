import { describe, expect, it, vi } from 'vitest';
import { READY_WAIT_MS } from '../ai/api';
import { createEngagementApi, type EngagementApi } from './api';

const fake = (): EngagementApi => ({
  getLeague: vi.fn(async () => ({ ok: true as const, data: {} as never })),
  setLeagueOptIn: vi.fn(async () => ({ ok: true as const, data: {} as never })),
  getDailyIncident: vi.fn(async () => ({ ok: true as const, data: {} as never })),
  submitDailyIncident: vi.fn(async () => ({ ok: false as const, reason: 'offline' as const })),
  getDailyIncidentLeaderboard: vi.fn(async () => ({ ok: false as const, reason: 'offline' as const })),
});

describe('createEngagementApi', () => {
  it('answers guest when nobody is signed in', async () => {
    const api = createEngagementApi(() => null);
    expect(await api.getLeague()).toEqual({ ok: false, reason: 'guest' });
    expect(await api.getDailyIncident('2026-01-01')).toEqual({ ok: false, reason: 'guest' });
  });

  it('passes calls through to the signed-in client', async () => {
    const c = fake();
    const api = createEngagementApi(() => c);
    await api.getDailyIncident('2026-01-01');
    expect(c.getDailyIncident).toHaveBeenCalledWith('2026-01-01');
  });

  it('a call made while the account is still being restored waits for it', async () => {
    const c = fake();
    let client: EngagementApi | null = null;
    let done!: () => void;
    const ready = new Promise<void>((r) => (done = r));
    const api = createEngagementApi(() => client, () => ready);
    const pending = api.getLeague();
    client = c; // the account comes back
    done();
    expect((await pending).ok).toBe(true);
  });

  it('gives up waiting after the limit and treats the player as a guest', async () => {
    vi.useFakeTimers();
    try {
      const api = createEngagementApi(() => null, () => new Promise(() => {}));
      const pending = api.getLeague();
      await vi.advanceTimersByTimeAsync(READY_WAIT_MS + 1);
      expect(await pending).toEqual({ ok: false, reason: 'guest' });
    } finally {
      vi.useRealTimers();
    }
  });
});
