import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStorage } from '../src';
import type { Account, Clock, SyncResponse } from '../src';
import { initialState, reduce } from '@stackopolis/game-core';
import type { GameEvent } from '@stackopolis/game-core';

let n = 0;
const ev = (): GameEvent => ({ id: `id-${++n}`, type: 'SessionFinished', at: 1_000 + n, minutes: 10 });
const account: Account = { userId: 'u1', getToken: async () => 'tok' };

function fakeClock(): Clock & { sleeps: number[] } {
  const c = { t: 0, sleeps: [] as number[], now: () => c.t, sleep: async (ms: number) => { c.sleeps.push(ms); c.t += ms; } };
  return c;
}

/** Fake server: idempotent by id, derives state with game-core. */
function fakeServer() {
  const seen = new Map<string, GameEvent>();
  const s = {
    calls: 0,
    failNext: [] as (number | 'network')[],
    handler: async (_url: unknown, init?: RequestInit): Promise<Response> => {
      s.calls++;
      const fail = s.failNext.shift();
      if (fail === 'network') throw new TypeError('offline');
      if (typeof fail === 'number') return new Response('{}', { status: fail });
      const { events } = JSON.parse(String(init?.body)) as { events: GameEvent[] };
      const accepted: string[] = [];
      const duplicate: string[] = [];
      for (const e of events) (seen.has(e.id) ? duplicate : accepted).push(e.id);
      for (const e of events) seen.set(e.id, e);
      let state = initialState();
      for (const e of seen.values()) state = reduce(state, e);
      const body: SyncResponse = { accepted, duplicate, rejected: [], state, serverTime: 0 };
      return new Response(JSON.stringify(body), { status: 200 });
    },
    seen,
  };
  return s;
}

function setup(over: Partial<ConstructorParameters<typeof ApiClient>[0]> = {}) {
  const server = fakeServer();
  const clock = fakeClock();
  const storage = new MemoryStorage();
  const client = new ApiClient({ baseUrl: 'http://api', storage, fetch: server.handler as typeof fetch, clock, ...over });
  return { server, clock, storage, client };
}

describe('outbox', () => {
  it('guest mode queues offline and never hits the network', async () => {
    const { client, server } = setup();
    await client.enqueue(ev());
    await client.enqueue(ev());
    const r = await client.flush();
    expect(r).toMatchObject({ ok: false, reason: 'guest' });
    expect(server.calls).toBe(0);
    expect(await client.pending()).toHaveLength(2);
    expect((await client.getState()).seen).toHaveProperty('id-' + (n - 1));
  });

  it('survives restart via storage', async () => {
    const { client, storage, server } = setup();
    await client.enqueue(ev());
    const again = new ApiClient({ baseUrl: 'http://api', storage, fetch: server.handler as typeof fetch });
    expect(await again.pending()).toHaveLength(1);
  });

  it('enqueue ignores a repeated id', async () => {
    const { client } = setup();
    const e = ev();
    await client.enqueue(e);
    await client.enqueue(e);
    expect(await client.pending()).toHaveLength(1);
  });

  it('flushes, clears acknowledged events and merges server state', async () => {
    const { client, server } = setup();
    client.setAccount(account);
    await client.enqueue(ev());
    await client.enqueue(ev());
    const r = await client.flush();
    expect(r).toMatchObject({ ok: true, sent: 2 });
    expect(await client.pending()).toHaveLength(0);
    expect(server.seen.size).toBe(2);
    expect((await client.getState()).days).toBeDefined();
  });

  it('retries with exponential backoff and keeps events until acknowledged', async () => {
    const { client, server, clock } = setup();
    client.setAccount(account);
    await client.enqueue(ev());
    server.failNext = ['network', 503, 'network'];
    const r = await client.flush();
    expect(r.ok).toBe(true);
    expect(server.calls).toBe(4);
    expect(clock.sleeps).toEqual([1000, 2000, 4000]);
  });

  it('gives up after maxRetries but keeps the events', async () => {
    const { client, server, clock } = setup({ maxRetries: 2 });
    client.setAccount(account);
    await client.enqueue(ev());
    server.failNext = ['network', 'network', 'network', 'network'];
    const r = await client.flush();
    expect(r).toMatchObject({ ok: false, reason: 'offline' });
    expect(clock.sleeps).toEqual([1000, 2000]);
    expect(await client.pending()).toHaveLength(1);
    // Later, connectivity returns.
    expect((await client.flush()).ok).toBe(true);
    expect(await client.pending()).toHaveLength(0);
  });

  it('caps the backoff delay', async () => {
    const { client, server, clock } = setup({ maxRetries: 5, baseDelayMs: 10_000, maxDelayMs: 25_000 });
    client.setAccount(account);
    await client.enqueue(ev());
    server.failNext = [500, 500, 500, 500, 500, 500];
    await client.flush();
    expect(clock.sleeps).toEqual([10_000, 20_000, 25_000, 25_000, 25_000]);
  });

  it('does not retry on 401', async () => {
    const { client, server } = setup();
    client.setAccount(account);
    await client.enqueue(ev());
    server.failNext = [401];
    expect(await client.flush()).toMatchObject({ ok: false, reason: 'unauthorized' });
    expect(server.calls).toBe(1);
    expect(await client.pending()).toHaveLength(1);
  });

  it('is duplicate-safe: a lost response means a resend that the server reports as duplicate', async () => {
    const { client, server } = setup();
    client.setAccount(account);
    const e = ev();
    server.seen.set(e.id, e); // server got it, but the client never saw the ack
    await client.enqueue(e);
    const r = await client.flush();
    expect(r.ok).toBe(true);
    expect(await client.pending()).toHaveLength(0);
    expect(server.seen.size).toBe(1);
  });

  it('concurrent flushes share one run', async () => {
    const { client, server } = setup();
    client.setAccount(account);
    await client.enqueue(ev());
    await Promise.all([client.flush(), client.flush()]);
    expect(server.calls).toBe(1);
  });

  it('splits into batches', async () => {
    const { client, server } = setup({ batchSize: 2 });
    client.setAccount(account);
    for (let i = 0; i < 5; i++) await client.enqueue(ev());
    const r = await client.flush();
    expect(r).toMatchObject({ ok: true, sent: 5 });
    expect(server.calls).toBe(3);
  });

  it('records rejections and drops them from the outbox', async () => {
    const e = ev();
    const fetchFn = (async () =>
      new Response(
        JSON.stringify({ accepted: [], duplicate: [], rejected: [{ id: e.id, reason: 'too old' }], state: initialState(), serverTime: 0 }),
      )) as unknown as typeof fetch;
    const { client } = setup({ fetch: fetchFn });
    client.setAccount(account);
    await client.enqueue(e);
    const r = await client.flush();
    expect(r).toMatchObject({ ok: true, rejected: [{ id: e.id, reason: 'too old' }] });
    expect(await client.pending()).toHaveLength(0);
    expect(await client.rejected()).toHaveLength(1);
  });

  it('upgradeGuest keeps the local outbox and syncs it to the new user', async () => {
    const { client, server, storage } = setup();
    await client.enqueue(ev());
    await client.enqueue(ev());
    expect(client.isGuest).toBe(true);
    const r = await client.upgradeGuest(account);
    expect(r).toMatchObject({ ok: true, sent: 2 });
    expect(client.isGuest).toBe(false);
    expect(server.seen.size).toBe(2);
    expect(await client.pending()).toHaveLength(0);
    expect(JSON.parse(storage.map.get('stackopolis:sync')!).userId).toBe('u1');
  });

  it('upgradeGuest offline keeps events for the next flush', async () => {
    const { client, server } = setup({ maxRetries: 0 });
    await client.enqueue(ev());
    server.failNext = ['network'];
    expect((await client.upgradeGuest(account)).ok).toBe(false);
    expect(await client.pending()).toHaveLength(1);
    expect((await client.flush()).ok).toBe(true);
  });
});

describe('pull and hydrate', () => {
  const sorted = (xs: GameEvent[]) => [...xs].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

  /** Fake GET /sync/events with cursor = index of the next event. Also accepts POST /sync. */
  function pullServer(serverEvents: GameEvent[], pageCap = 500) {
    const log = sorted(serverEvents);
    const s = {
      urls: [] as string[],
      auth: [] as (string | null)[],
      posted: [] as string[],
      failNext: [] as (number | 'network')[],
      handler: async (url: unknown, init?: RequestInit): Promise<Response> => {
        const u = new URL(String(url));
        const fail = s.failNext.shift();
        if (fail === 'network') throw new TypeError('offline');
        if (typeof fail === 'number') return new Response('{}', { status: fail });
        if (init?.method === 'POST') {
          const { events } = JSON.parse(String(init.body)) as { events: GameEvent[] };
          s.posted.push(...events.map((e) => e.id));
          let state = initialState();
          for (const e of [...log, ...events]) state = reduce(state, e);
          return new Response(JSON.stringify({ accepted: events.map((e) => e.id), duplicate: [], rejected: [], state, serverTime: 0 }));
        }
        s.urls.push(u.pathname + u.search);
        s.auth.push(new Headers(init?.headers).get('authorization'));
        const start = Number(u.searchParams.get('after') ?? 0);
        const size = Math.min(Number(u.searchParams.get('limit') ?? 200), pageCap);
        const events = log.slice(start, start + size);
        const next = start + size < log.length ? String(start + size) : null;
        let state = initialState();
        for (const e of log) state = reduce(state, e);
        return new Response(JSON.stringify({ events, nextCursor: next, state, serverTime: 42 }));
      },
    };
    return s;
  }
  const mk = (server: ReturnType<typeof pullServer>) => {
    const client = new ApiClient({ baseUrl: 'http://api', storage: new MemoryStorage(), fetch: server.handler as typeof fetch, clock: fakeClock() });
    client.setAccount(account);
    return client;
  };

  it('pullAll walks every page and reports each one', async () => {
    const all = Array.from({ length: 7 }, ev);
    const server = pullServer(all);
    const client = mk(server);
    const pages: number[] = [];
    const r = await client.pullAll({ pageSize: 3, onPage: (evs, i) => pages.push(i * 100 + evs.length) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.events.map((e) => e.id)).toEqual(sorted(all).map((e) => e.id));
    expect(pages).toEqual([3, 103, 201]);
    expect(server.urls).toEqual(['/sync/events?limit=3', '/sync/events?limit=3&after=3', '/sync/events?limit=3&after=6']);
    expect(server.auth.every((a) => a === 'Bearer tok')).toBe(true);
    expect(r.serverTime).toBe(42);
  });

  it('pullAll as guest does nothing; retries transient failures; reports 401', async () => {
    const server = pullServer([ev()]);
    const guest = new ApiClient({ baseUrl: 'http://api', storage: new MemoryStorage(), fetch: server.handler as typeof fetch });
    expect(await guest.pullAll()).toMatchObject({ ok: false, reason: 'guest' });
    expect(server.urls).toHaveLength(0);

    const client = mk(server);
    server.failNext = ['network', 503];
    expect((await client.pullAll()).ok).toBe(true);
    server.failNext = [401];
    expect(await client.pullAll()).toMatchObject({ ok: false, reason: 'unauthorized' });
  });

  it('pulled events are never queued or re-sent', async () => {
    const theirs = [ev(), ev()];
    const server = pullServer(theirs);
    const client = mk(server);
    await client.enqueue(theirs[0]!); // queued locally before the pull
    await client.pullAll();
    expect(await client.pending()).toHaveLength(0);
    await client.enqueue(theirs[1]!); // server already has it
    expect(await client.pending()).toHaveLength(0);
    await client.flush();
    expect(server.posted).toEqual([]);
  });

  it('hydrate: empty local', async () => {
    const theirs = [ev(), ev()];
    const r = await mk(pullServer(theirs)).hydrate([]);
    expect(r).toMatchObject({ ok: true, toUpload: [] });
    if (r.ok) expect(r.events.map((e) => e.id)).toEqual(sorted(theirs).map((e) => e.id));
  });

  it('hydrate: empty server keeps everything queued for upload', async () => {
    const mine = [ev(), ev()];
    const server = pullServer([]);
    const client = mk(server);
    const r = await client.hydrate(mine);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.toUpload.sort()).toEqual(mine.map((e) => e.id).sort());
    expect((await client.pending()).map((e) => e.id).sort()).toEqual(r.toUpload);
    await client.flush();
    expect(server.posted.sort()).toEqual(r.toUpload);
  });

  it('hydrate: overlap is a union without duplicates; only local-only is uploaded', async () => {
    const shared = ev();
    const theirs = ev();
    const mine = ev();
    const server = pullServer([shared, theirs]);
    const client = mk(server);
    const r = await client.hydrate([shared, mine]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.events.map((e) => e.id)).toEqual(sorted([shared, theirs, mine]).map((e) => e.id));
    expect(r.toUpload).toEqual([mine.id]);
    expect((await client.pending()).map((e) => e.id)).toEqual([mine.id]);
    await client.flush();
    expect(server.posted).toEqual([mine.id]);
  });

  it('hydrate propagates failure and leaves local events alone', async () => {
    const server = pullServer([ev()]);
    const client = mk(server);
    server.failNext = [401];
    expect(await client.hydrate([ev()])).toEqual({ ok: false, reason: 'unauthorized' });
    expect(await client.pending()).toHaveLength(0);
  });
});
