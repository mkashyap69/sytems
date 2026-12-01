import { describe, expect, it } from 'vitest';
import { ApiClient, MemoryStorage } from '../src';
import type { Account, Clock } from '../src';

const account: Account = { userId: 'u1', getToken: async () => 'tok' };

interface Call {
  url: string;
  method: string;
  auth: string | null;
  body: unknown;
}

function setup(responses: (Response | 'network')[]) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const clock: Clock = { now: () => 0, sleep: async (ms) => void sleeps.push(ms) };
  const fetchFake = (async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: new Headers(init?.headers).get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = responses.shift();
    if (r === 'network') throw new TypeError('offline');
    return r ?? new Response('{}', { status: 500 });
  }) as unknown as typeof fetch;
  const client = new ApiClient({ baseUrl: 'http://api', storage: new MemoryStorage(), fetch: fetchFake, clock });
  return { client, calls, sleeps };
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const status = (code: number, body: unknown = {}) => new Response(JSON.stringify(body), { status: code });
const graph = { nodes: [{ id: 'a', kind: 'client' }], edges: [] };

describe('201 Created', () => {
  it('counts as success and is sent exactly once', async () => {
    const { client, calls, sleeps } = setup([status(201, { id: 'b1', title: 'x' })]);
    client.setAccount(account);
    expect(await client.blueprints.save({ title: 'x', origin: 'sandbox', graph })).toEqual({ ok: true, data: { id: 'b1', title: 'x' } });
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });
});

describe('community calls', () => {
  it('are guest-safe except the public shared read', async () => {
    const { client, calls } = setup([ok({ title: 'T', authorName: 'Ada' })]);
    expect(await client.blueprints.save({ title: 'x', origin: 'sandbox', graph })).toEqual({ ok: false, reason: 'guest' });
    expect(await client.getEntitlements()).toEqual({ ok: false, reason: 'guest' });
    expect(await client.friends.list()).toEqual({ ok: false, reason: 'guest' });
    expect(await client.privacy.export()).toEqual({ ok: false, reason: 'guest' });
    expect(calls).toHaveLength(0);
    const shared = await client.blueprints.shared('tok/with space');
    expect(shared).toMatchObject({ ok: true, data: { authorName: 'Ada' } });
    expect(calls[0]).toMatchObject({ url: 'http://api/shared/tok%2Fwith%20space', method: 'GET', auth: null });
  });

  it('blueprints: save, list unwraps, share, remix, remove use the right paths and the bearer token', async () => {
    const { client, calls } = setup([ok({ id: 'b1' }), ok({ blueprints: [{ id: 'b1' }] }), ok({ shareToken: 't', sharePath: '/shared/t' }), ok({ id: 'b2' }), ok({ deleted: true })]);
    client.setAccount(account);
    expect(await client.blueprints.save({ title: 'x', origin: 'level', levelId: 'w1', graph })).toMatchObject({ ok: true });
    expect(await client.blueprints.list()).toEqual({ ok: true, data: [{ id: 'b1' }] });
    await client.blueprints.share('b1');
    await client.blueprints.remix('tok', 'My take');
    await client.blueprints.remove('b1');
    expect(calls.map((c) => `${c.method} ${c.url.slice(10)}`)).toEqual(['POST /blueprints', 'GET /blueprints', 'POST /blueprints/b1/share', 'POST /shared/tok/remix', 'DELETE /blueprints/b1']);
    expect(calls.every((c) => c.auth === 'Bearer tok')).toBe(true);
    expect(calls[0]!.body).toMatchObject({ origin: 'level', levelId: 'w1' });
    expect(calls[3]!.body).toEqual({ title: 'My take' });
  });

  it('maps refusals to reasons with the server code and message', async () => {
    const { client } = setup([
      status(402, { error: 'pro_required', message: 'Pro only' }),
      status(404, { error: 'not_found' }),
      status(422, { error: 'link_not_allowed', message: 'No links' }),
      status(409, { error: 'guild_full', message: 'Full' }),
      status(401),
    ]);
    client.setAccount(account);
    expect(await client.events.join('x')).toEqual({ ok: false, reason: 'rejected', error: 'pro_required', message: 'Pro only' });
    expect(await client.teams.progress('t')).toMatchObject({ ok: false, reason: 'not-found' });
    expect(await client.reviews.leave('r', { ratings: { clarity: 1, scalability: 1, reliability: 1, cost: 1 }, text: 'http://x' })).toMatchObject({ ok: false, reason: 'rejected', error: 'link_not_allowed' });
    expect(await client.guilds.join('CODE')).toMatchObject({ ok: false, error: 'guild_full' });
    expect(await client.friends.code()).toEqual({ ok: false, reason: 'unauthorized' });
  });

  it('retries a flaky network and a 500 with backoff, but not a 4xx', async () => {
    const { client, calls, sleeps } = setup([ 'network', status(500), ok({ plan: 'pro', features: {} }) ]);
    client.setAccount(account);
    expect(await client.getEntitlements()).toMatchObject({ ok: true, data: { plan: 'pro' } });
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
    const second = setup([status(400, { error: 'invalid_input' })]);
    second.client.setAccount(account);
    expect(await second.client.report({ targetType: 'review', targetId: 'r1' }, 'spam')).toMatchObject({ ok: false, reason: 'rejected', error: 'invalid_input' });
    expect(second.calls).toHaveLength(1);
  });

  it('social, events, teams and privacy calls hit the documented routes', async () => {
    const { client, calls } = setup(Array.from({ length: 22 }, () => ok({ events: [], friends: [], blocks: [], guild: null, requests: [], teams: [], invites: [], members: [], items: [] })));
    client.setAccount(account);
    await client.events.active();
    await client.events.submit('bf', { graph, claimed: { stars: 1, costPerMonth: 1, p99Ms: 1 } });
    await client.events.leaderboard('bf');
    await client.friends.request('ABCD2345');
    await client.friends.accept('f1');
    await client.friends.remove('f1');
    await client.blocks.add({ shareToken: 'tok' });
    await client.guilds.create('Cache Money');
    await client.guilds.mine();
    await client.guilds.kick('m1');
    await client.reviews.request('b1', 'please');
    await client.reviews.open();
    await client.report({ targetType: 'blueprint', targetId: 'tok' }, 'abuse', 'rude');
    await client.moderation.queue();
    await client.moderation.decide('review', 'r1', 'restore');
    await client.teams.create('Acme');
    await client.teams.invite('t1', 'bo@acme.test');
    await client.teams.acceptInvite('secret');
    await client.teams.setRole('t1', 'm1', 'admin');
    await client.teams.progress('t1');
    await client.privacy.export();
    await client.privacy.deleteAccount();
    expect(calls.map((c) => `${c.method} ${c.url.slice(10)}`)).toEqual([
      'GET /events/active', 'POST /events/bf/submit', 'GET /events/bf/leaderboard', 'POST /friends/requests', 'POST /friends/requests/f1/accept', 'DELETE /friends/f1',
      'POST /blocks', 'POST /guilds', 'GET /guilds/mine', 'DELETE /guilds/members/m1', 'POST /reviews/requests', 'GET /reviews/requests/open', 'POST /reports',
      'GET /moderation/queue', 'POST /moderation/decisions', 'POST /teams', 'POST /teams/t1/invites', 'POST /teams/invites/accept', 'POST /teams/t1/members/m1/role',
      'GET /teams/t1/progress', 'GET /account/export', 'DELETE /account',
    ]);
    expect(calls[12]!.body).toEqual({ targetType: 'blueprint', targetId: 'tok', reason: 'abuse', note: 'rude' });
    expect(calls[21]!.body).toEqual({ confirm: 'DELETE MY ACCOUNT' });
  });
});
