import { describe, expect, it } from 'vitest';
import { InMemoryRepository, handleSync, MAX_BATCH, createSyncRequestHandler } from '../src';
import type { SyncResponse } from '../src';

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);
const H = 3_600_000;
const D = 24 * H;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const ev = (over: Record<string, unknown> = {}) => ({ id: uuid(), type: 'SessionFinished', at: NOW - H, minutes: 12, ...over });

async function sync(repo: InMemoryRepository, events: unknown[], userId = 'u1', now = NOW) {
  const r = await handleSync({ userId, body: { events }, repo, now });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  return r.body;
}

describe('sync handler', () => {
  it('accepts valid events and derives state', async () => {
    const repo = new InMemoryRepository();
    const e = ev();
    const res = await sync(repo, [e]);
    expect(res.accepted).toEqual([e.id]);
    expect(res.duplicate).toEqual([]);
    expect(res.serverTime).toBe(NOW);
    expect(Object.keys(res.state.seen)).toEqual([e.id]);
    expect(repo.states.get('u1')).toEqual(res.state);
  });

  it('retries are idempotent', async () => {
    const repo = new InMemoryRepository();
    const e = ev();
    const a = await sync(repo, [e]);
    const b = await sync(repo, [e]);
    expect(b.accepted).toEqual([]);
    expect(b.duplicate).toEqual([e.id]);
    expect(b.state).toEqual(a.state);
    expect(repo.events.size).toBe(1);
  });

  it('idempotency is per user: two users syncing the same event id both get it', async () => {
    const repo = new InMemoryRepository();
    const id = uuid();
    const done = { id, type: 'OnboardingCompleted', at: NOW - H, dailyGoalMinutes: 10 };
    const a = await sync(repo, [done], 'u1');
    const b = await sync(repo, [{ ...done, dailyGoalMinutes: 20 }], 'u2');
    expect(a.accepted).toEqual([id]);
    expect(b.accepted).toEqual([id]);
    expect(b.duplicate).toEqual([]);
    expect(repo.events.size).toBe(2);
    expect(a.state.settings).toMatchObject({ onboarded: true, dailyGoalMinutes: 10 });
    expect(b.state.settings).toMatchObject({ onboarded: true, dailyGoalMinutes: 20 });
    expect(repo.states.get('u2')).toEqual(b.state);
    // the same user retrying is still a duplicate
    const again = await sync(repo, [done], 'u1');
    expect(again.duplicate).toEqual([id]);
    expect(repo.events.size).toBe(2);
    expect((await repo.listEvents('u1')).map((e) => e.id)).toEqual([id]);
    expect((await repo.listEventsPage('u2', null, 10)).map((e) => e.id)).toEqual([id]);
  });

  it('treats a repeated id inside one batch as duplicate', async () => {
    const repo = new InMemoryRepository();
    const e = ev();
    const res = await sync(repo, [e, e]);
    expect(res.accepted).toEqual([e.id]);
    expect(res.duplicate).toEqual([e.id]);
  });

  it('rejects partially and still accepts the good ones', async () => {
    const repo = new InMemoryRepository();
    const good = ev();
    const bad = ev({ minutes: 'lots' });
    const unknown = ev({ type: 'Nope' });
    const res = await sync(repo, [good, bad, unknown, 42]);
    expect(res.accepted).toEqual([good.id]);
    expect(res.rejected.map((r) => r.id)).toEqual([bad.id, unknown.id, '']);
    expect(res.rejected[0]?.reason).toMatch(/invalid/);
  });

  it('rejects non-uuid ids', async () => {
    const res = await sync(new InMemoryRepository(), [ev({ id: 'abc' })]);
    expect(res.rejected).toHaveLength(1);
  });

  it('enforces clock-skew rules', async () => {
    const repo = new InMemoryRepository();
    const ok1 = ev({ at: NOW + 47 * H });
    const future = ev({ at: NOW + 49 * H });
    const ok2 = ev({ at: NOW - 29 * D });
    const old = ev({ at: NOW - 31 * D });
    const res = await sync(repo, [ok1, future, ok2, old]);
    expect(res.accepted.sort()).toEqual([ok1.id, ok2.id].sort());
    expect(res.rejected.map((r) => r.id).sort()).toEqual([future.id, old.id].sort());
    expect(res.rejected.find((r) => r.id === future.id)?.reason).toMatch(/future/);
    expect(res.rejected.find((r) => r.id === old.id)?.reason).toMatch(/30 days/);
  });

  it('rejects server-issued event types', async () => {
    const e = { id: uuid(), type: 'FreezeEarned', at: NOW, reason: 'cheat' };
    const res = await sync(new InMemoryRepository(), [e]);
    expect(res.accepted).toEqual([]);
    expect(res.rejected[0]).toMatchObject({ id: e.id });
    expect(res.state.freezes).toBe(0);
  });

  it('state is authoritative: XP comes from the log, client-claimed state is ignored', async () => {
    const repo = new InMemoryRepository();
    const lvl = { id: uuid(), type: 'LevelCompleted', at: NOW - H, levelId: 'w0-l1', stars: 3, xp: 50 };
    const res = await handleSync({
      userId: 'u1',
      body: { events: [lvl], state: { xp: 999999 } },
      repo,
      now: NOW,
    });
    expect((res.body as SyncResponse).state.xp).toBe(50);
  });

  it('rebuilds over all events across batches, regardless of arrival order', async () => {
    const repo = new InMemoryRepository();
    const l1 = { id: uuid(), type: 'LevelCompleted', at: NOW - 2 * H, levelId: 'a', stars: 2, xp: 30 };
    const l2 = { id: uuid(), type: 'LevelCompleted', at: NOW - 3 * H, levelId: 'b', stars: 2, xp: 20 };
    await sync(repo, [l1]);
    const res = await sync(repo, [l2]);
    expect(res.state.xp).toBe(50);
    const other = new InMemoryRepository();
    const res2 = await sync(other, [l2, l1]);
    expect(res2.state).toEqual(res.state);
  });

  it('isolates users', async () => {
    const repo = new InMemoryRepository();
    await sync(repo, [{ id: uuid(), type: 'LevelCompleted', at: NOW - H, levelId: 'a', stars: 1, xp: 40 }], 'u1');
    const res = await sync(repo, [], 'u2');
    expect(res.state.xp).toBe(0);
  });

  it('caps the batch at 200', async () => {
    const repo = new InMemoryRepository();
    const ok = await handleSync({ userId: 'u', body: { events: Array.from({ length: MAX_BATCH }, () => ev()) }, repo, now: NOW });
    expect(ok.status).toBe(200);
    const big = await handleSync({ userId: 'u', body: { events: Array.from({ length: MAX_BATCH + 1 }, () => ev()) }, repo, now: NOW });
    expect(big.status).toBe(413);
  });

  it('400 on malformed body', async () => {
    const r = await handleSync({ userId: 'u', body: { nope: 1 }, repo: new InMemoryRepository(), now: NOW });
    expect(r.status).toBe(400);
  });
});

describe('http wrapper', () => {
  const mk = () =>
    createSyncRequestHandler({
      repo: new InMemoryRepository(),
      now: () => NOW,
      authenticate: async (h) => (h === 'Bearer good' ? 'u1' : null),
    });
  const post = (auth: string | null, body: string) =>
    new Request('http://x/sync', { method: 'POST', body, headers: auth ? { authorization: auth } : {} });

  it('401 without a valid token', async () => {
    expect((await mk()(post(null, '{}'))).status).toBe(401);
  });
  it('400 on bad JSON, 405 on GET, 200 on good', async () => {
    const h = mk();
    expect((await h(post('Bearer good', '{'))).status).toBe(400);
    expect((await h(new Request('http://x/sync'))).status).toBe(405);
    const r = await h(post('Bearer good', JSON.stringify({ events: [ev()] })));
    expect(r.status).toBe(200);
    expect(((await r.json()) as SyncResponse).accepted).toHaveLength(1);
  });
});

describe('pull (GET /sync/events)', () => {
  const T = NOW - 2 * H;
  const mk = (repo = new InMemoryRepository()) => ({
    repo,
    h: createSyncRequestHandler({
      repo,
      now: () => NOW,
      authenticate: async (a) => (a === 'Bearer u1' ? 'u1' : a === 'Bearer u2' ? 'u2' : null),
    }),
  });
  const get = (qs = '', auth: string | null = 'Bearer u1') =>
    new Request(`http://x/sync/events${qs}`, { headers: auth ? { authorization: auth } : {} });
  type Pull = { events: { id: string; at: number }[]; nextCursor: string | null; serverTime: number; state: { seen: Record<string, unknown> } };
  const pull = async (h: (r: Request) => Promise<Response>, qs = '', auth: string | null = 'Bearer u1') => {
    const r = await h(get(qs, auth));
    return { status: r.status, body: (await r.json()) as Pull };
  };

  it('requires auth', async () => {
    const { h } = mk();
    expect((await pull(h, '', null)).status).toBe(401);
    expect((await pull(h, '', 'Bearer bad')).status).toBe(401);
  });

  it('pages in (at, id) order with equal timestamps and no gaps or repeats', async () => {
    const { repo, h } = mk();
    const events = Array.from({ length: 7 }, (_, i) => ev({ at: T + (i < 5 ? 0 : 1000) }));
    await sync(repo, [...events].reverse());
    const expected = [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).map((e) => e.id);
    const got: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs: string = `?limit=3${cursor ? `&after=${cursor}` : ''}`;
      const { status, body } = await pull(h, qs);
      expect(status).toBe(200);
      expect(body.serverTime).toBe(NOW);
      expect(Object.keys(body.state.seen)).toHaveLength(7);
      got.push(...body.events.map((e) => e.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(got).toEqual(expected);
  });

  it('last page has null cursor when the count is an exact multiple', async () => {
    const { repo, h } = mk();
    await sync(repo, [ev(), ev()]);
    const a = await pull(h, '?limit=2');
    expect(a.body.events).toHaveLength(2);
    expect(a.body.nextCursor).toBeNull();
  });

  it('caps limit at 500 and defaults when absent', async () => {
    const { repo, h } = mk();
    for (let i = 0; i < 3; i++) await sync(repo, Array.from({ length: 200 }, () => ev()));
    const big = await pull(h, '?limit=100000');
    expect(big.body.events).toHaveLength(500);
    expect(big.body.nextCursor).not.toBeNull();
    const rest = await pull(h, `?limit=100000&after=${big.body.nextCursor}`);
    expect(rest.body.events).toHaveLength(100);
    expect(rest.body.nextCursor).toBeNull();
    expect((await pull(h)).body.events).toHaveLength(200);
  });

  it('only returns the caller events', async () => {
    const { repo, h } = mk();
    const mine = ev();
    await sync(repo, [mine], 'u1');
    await sync(repo, [ev(), ev()], 'u2');
    const a = await pull(h);
    expect(a.body.events.map((e) => e.id)).toEqual([mine.id]);
    expect(Object.keys(a.body.state.seen)).toEqual([mine.id]);
    expect((await pull(h, '', 'Bearer u2')).body.events).toHaveLength(2);
  });

  it('empty log gives empty page', async () => {
    const { h } = mk();
    const r = await pull(h);
    expect(r.body.events).toEqual([]);
    expect(r.body.nextCursor).toBeNull();
  });

  it('400 on bad cursor or limit', async () => {
    const { h } = mk();
    expect((await pull(h, '?after=garbage!!')).status).toBe(400);
    expect((await pull(h, `?after=${btoa('1|not-a-uuid')}`)).status).toBe(400);
    expect((await pull(h, '?limit=0')).status).toBe(400);
    expect((await pull(h, '?limit=abc')).status).toBe(400);
  });

  it('other GET paths are 405', async () => {
    const { h } = mk();
    expect((await h(new Request('http://x/sync', { headers: { authorization: 'Bearer u1' } }))).status).toBe(405);
  });
});
