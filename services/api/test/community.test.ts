import { describe, expect, it } from 'vitest';
import { checkText, hasBlockedWord, verifySubmission } from '../src';
import { D, H, NOW, USERS, giveProgress, harness } from './community-helpers';
import type { Harness } from './community-helpers';
import { design, scenario } from './helpers';

const graph = design(2, { cache: true, dbCap: 5000 });
const saveBody = (over: Record<string, unknown> = {}) => ({ title: 'Lunch rush fix', origin: 'level', levelId: 'w1-l3', graph, simSummary: { stars: 3, costPerMonth: 120 }, ...over });

async function saved(h: Harness, user: 'ada' | 'bo' = 'ada', over: Record<string, unknown> = {}) {
  const r = await h.call(user, 'POST', '/blueprints', saveBody(over));
  expect(r.status).toBe(201);
  return r.body.id as string;
}
async function shared(h: Harness, user: 'ada' | 'bo' = 'ada') {
  const id = await saved(h, user);
  const s = await h.call(user, 'POST', `/blueprints/${id}/share`);
  expect(s.status).toBe(200);
  return { id, token: s.body.shareToken as string };
}

describe('text filter', () => {
  it('limits length, strips links and rude words, normalises whitespace', () => {
    expect(checkText('  Nice   design  ', 'title')).toEqual({ ok: true, text: 'Nice design' });
    expect(checkText('x'.repeat(81), 'title')).toMatchObject({ ok: false, error: 'too_long' });
    expect(checkText('short', 'reviewBody')).toMatchObject({ ok: false, error: 'too_short' });
    for (const t of ['see https://spam.example', 'visit www.x.y', 'buy at cheap.xyz now', 'mail me a@b.co', 'see example.com']) {
      expect(checkText(t, 'note')).toMatchObject({ ok: false, error: 'link_not_allowed' });
    }
    expect(checkText('use node.js and a cache', 'note')).toMatchObject({ ok: true });
    expect(hasBlockedWord('what the f u c k')).toBe(true);
    expect(hasBlockedWord('sh1t design')).toBe(true);
    expect(hasBlockedWord('a classic assessment of the Scunthorpe problem')).toBe(false);
  });
});

describe('blueprint gallery', () => {
  it('saves level and sandbox designs and lists only mine', async () => {
    const h = await harness();
    await saved(h);
    const sb = await h.call('ada', 'POST', '/blueprints', saveBody({ origin: 'sandbox', levelId: undefined, title: 'Playground' }));
    expect(sb.status).toBe(201);
    expect(sb.body).toMatchObject({ origin: 'sandbox', levelId: null, shared: false });
    await saved(h, 'bo');
    const mine = await h.call('ada', 'GET', '/blueprints');
    expect(mine.body.blueprints).toHaveLength(2);
    expect(mine.body.blueprints[0]).not.toHaveProperty('graph');
    expect((await h.call(null, 'GET', '/blueprints')).status).toBe(401);
    const id = mine.body.blueprints[0].id;
    expect((await h.call('ada', 'GET', `/blueprints/${id}`)).body.graph.nodes.length).toBeGreaterThan(1);
    expect((await h.call('bo', 'GET', `/blueprints/${id}`)).status).toBe(404);
  });

  it('validates shape and size', async () => {
    const h = await harness();
    const post = (b: unknown) => h.call('ada', 'POST', '/blueprints', b);
    expect((await post(saveBody({ graph: { nodes: [], edges: [] } }))).status).toBe(400);
    expect((await post(saveBody({ graph: { nodes: [...graph.nodes, graph.nodes[0]], edges: [] } }))).status).toBe(400);
    expect((await post(saveBody({ graph: { nodes: graph.nodes, edges: [{ from: 'client', to: 'ghost' }] } }))).status).toBe(400);
    expect((await post(saveBody({ levelId: undefined }))).status).toBe(400);
    expect((await post(saveBody({ origin: 'sandbox' }))).status).toBe(400);
    expect((await post(saveBody({ origin: 'mine' }))).status).toBe(400);
    const many = Array.from({ length: 41 }, (_, i) => ({ ...graph.nodes[0], id: `n${i}` }));
    expect((await post(saveBody({ graph: { nodes: many, edges: [] } }))).status).toBe(400);
    expect((await post(saveBody({ simSummary: { stars: 9 } }))).status).toBe(400);
    expect((await post(saveBody({ title: 'free money at http://spam.example' }))).status).toBe(422);
    expect((await h.call('ada', 'GET', '/blueprints')).body.blueprints).toHaveLength(0);
  });

  it('caps the gallery', async () => {
    const h = await harness();
    for (let i = 0; i < 100; i++) await h.db.insert('blueprints', { id: `bp${i}`, user_id: USERS.ada, title: 't', created_at: 'x' });
    const r = await h.call('ada', 'POST', '/blueprints', saveBody());
    expect(r).toMatchObject({ status: 409, body: { error: 'gallery_full' } });
  });

  it('shares by an unguessable token, reads publicly with no ids, and unshares', async () => {
    const h = await harness();
    const { id, token } = await shared(h);
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect((await h.call('ada', 'POST', `/blueprints/${id}/share`)).body.shareToken).toBe(token); // idempotent
    const pub = await h.call(null, 'GET', `/shared/${token}`);
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ title: 'Lunch rush fix', authorName: 'Ada', origin: 'level' });
    const text = JSON.stringify(pub.body);
    expect(text).not.toContain(USERS.ada);
    expect(text).not.toMatch(/user_?id/i);
    expect((await h.call('bo', 'POST', `/blueprints/${id}/share`)).status).toBe(404);
    expect((await h.call(null, 'GET', '/shared/not-a-token')).status).toBe(404);
    await h.call('ada', 'POST', `/blueprints/${id}/unshare`);
    expect((await h.call(null, 'GET', `/shared/${token}`)).status).toBe(404);
    expect((await h.call('ada', 'GET', '/blueprints')).body.blueprints[0].shared).toBe(false);
  });

  it('tokens are unique across blueprints', async () => {
    const h = await harness();
    const tokens = new Set<string>();
    for (let i = 0; i < 20; i++) tokens.add((await shared(h)).token);
    expect(tokens.size).toBe(20);
  });

  it('remix copies into my gallery with the display name only', async () => {
    const h = await harness();
    const { token } = await shared(h, 'ada');
    const r = await h.call('bo', 'POST', `/shared/${token}/remix`, {});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ remixedFrom: 'Ada', shared: false, title: 'Remix of Lunch rush fix' });
    expect(JSON.stringify(r.body)).not.toContain(USERS.ada);
    const mine = await h.call('bo', 'GET', `/blueprints/${r.body.id}`);
    expect(mine.body.graph).toEqual((await h.call(null, 'GET', `/shared/${token}`)).body.graph);
    expect((await h.call('bo', 'POST', '/shared/aaaaaaaaaaaaaaaaaaaaaaaaaaaa/remix', {})).status).toBe(404);
  });

  it('delete removes the blueprint, its link and its review requests', async () => {
    const h = await harness();
    const { id, token } = await shared(h);
    await h.call('ada', 'POST', '/reviews/requests', { blueprintId: id });
    expect((await h.call('ada', 'DELETE', `/blueprints/${id}`)).status).toBe(200);
    expect((await h.call(null, 'GET', `/shared/${token}`)).status).toBe(404);
    expect(h.db.table('review_requests')).toHaveLength(0);
  });
});

describe('seasonal events', () => {
  const rules = { kind: 'sim', brief: 'Black Friday', scenario, seed: 99, minStars: 1 };
  async function withEvent(h: Harness, over: Record<string, unknown> = {}) {
    await h.db.insert('seasonal_events', {
      id: 'black-friday', name: 'Black Friday Rush', starts_at: new Date(NOW - D).toISOString(), ends_at: new Date(NOW + D).toISOString(), rules, reward: { bytes: 100, badge: 'bf' }, ...over,
    });
  }
  const claim = (g = graph) => {
    const v = verifySubmission(scenario, g, 99);
    return { v, claimed: { stars: v.stars, costPerMonth: v.costPerMonth, p99Ms: v.p99Ms } };
  };

  it('lists only events open now', async () => {
    const h = await harness();
    await withEvent(h);
    await withEvent(h, { id: 'later', starts_at: new Date(NOW + D).toISOString(), ends_at: new Date(NOW + 2 * D).toISOString() });
    await withEvent(h, { id: 'over', starts_at: new Date(NOW - 3 * D).toISOString(), ends_at: new Date(NOW - 2 * D).toISOString() });
    const r = await h.call('ada', 'GET', '/events/active');
    expect(r.body.events.map((e: { id: string }) => e.id)).toEqual(['black-friday']);
    expect(r.body.events[0]).toMatchObject({ joined: false, reward: { bytes: 100, badge: 'bf' } });
    expect((await h.call('ada', 'POST', '/events/black-friday/join')).status).toBe(200);
    expect((await h.call('ada', 'POST', '/events/black-friday/join')).status).toBe(200);
    expect((await h.call('ada', 'GET', '/events/active')).body.events[0].joined).toBe(true);
    expect(h.db.table('seasonal_event_entries')).toHaveLength(1);
    expect((await h.call('ada', 'POST', '/events/over/join')).status).toBe(409);
    expect((await h.call('ada', 'POST', '/events/nope/join')).status).toBe(404);
  });

  it('verifies with the sim, rejects a false claim, keeps the best, and ranks', async () => {
    const h = await harness();
    await withEvent(h);
    const good = claim();
    expect(good.v.stars).toBeGreaterThanOrEqual(1);
    const lie = await h.call('ada', 'POST', '/events/black-friday/submit', { graph, claimed: { ...good.claimed, stars: 3, costPerMonth: 1 } });
    expect(lie.status).toBe(422);
    expect(lie.body.verified).toBeDefined();
    const a = await h.call('ada', 'POST', '/events/black-friday/submit', { graph, claimed: good.claimed });
    expect(a.body).toMatchObject({ stored: true, rank: 1 });
    const cheaper = design(1, { cache: true, dbCap: 5000 });
    const c2 = claim(cheaper);
    const b = await h.call('bo', 'POST', '/events/black-friday/submit', { graph: cheaper, claimed: c2.claimed });
    expect(b.status).toBe(200);
    if (c2.v.stars >= 1) {
      const lb = await h.call('ada', 'GET', '/events/black-friday/leaderboard');
      expect(lb.body.entries.map((e: { displayName: string }) => e.displayName).sort()).toEqual(['Ada', 'Bo']);
      expect(lb.body.entries[0].rank).toBe(1);
      expect(JSON.stringify(lb.body)).not.toContain(USERS.ada);
      expect(lb.body).toMatchObject({ rewardEarned: true, reward: { bytes: 100, badge: 'bf' } });
    }
    const again = await h.call('ada', 'POST', '/events/black-friday/submit', { graph, claimed: good.claimed });
    expect(again.body.stored).toBe(false);
    expect(h.db.table('seasonal_event_entries').find((e) => e.user_id === USERS.ada)!.attempts).toBe(2);
  });

  it('refuses submissions when closed and uses an injected verifier', async () => {
    const calls: number[] = [];
    const h = await harness({ verify: (_s, _g, seed) => (calls.push(seed), { passed: true, stars: 3, costPerMonth: 10, p99Ms: 5, errorRate: 0 }) });
    await withEvent(h);
    await withEvent(h, { id: 'over', starts_at: new Date(NOW - 3 * D).toISOString(), ends_at: new Date(NOW - 2 * D).toISOString() });
    const body = { graph, claimed: { stars: 3, costPerMonth: 10, p99Ms: 5 } };
    expect((await h.call('ada', 'POST', '/events/over/submit', body)).status).toBe(409);
    expect((await h.call('ada', 'POST', '/events/black-friday/submit', body)).status).toBe(200);
    expect(calls).toEqual([99]);
    expect((await h.call('ada', 'POST', '/events/black-friday/submit', { graph: { nodes: [], edges: [] }, claimed: body.claimed })).status).toBe(400);
  });
});

describe('entitlements and billing', () => {
  const STRIPE_SECRET = 'whsec_test_secret';
  const RC_SECRET = 'rc_test_secret';
  async function sign(body: string, t = Math.floor(NOW / 1000), secret = STRIPE_SECRET) {
    const { hmacSha256Hex } = await import('../src');
    return `t=${t},v1=${await hmacSha256Hex(secret, `${t}.${body}`)}`;
  }
  const stripeEvent = (id: string, over: Record<string, unknown> = {}, obj: Record<string, unknown> = {}) =>
    JSON.stringify({
      id, type: 'customer.subscription.updated', created: Math.floor(NOW / 1000),
      data: { object: { status: 'active', current_period_end: Math.floor((NOW + 30 * D) / 1000), metadata: { user_id: USERS.ada }, ...obj } },
      ...over,
    });
  const mk = () => harness({ stripeWebhookSecret: STRIPE_SECRET, revenueCatWebhookSecret: RC_SECRET });

  it('starts free and lists the gates', async () => {
    const h = await mk();
    const r = await h.call('ada', 'GET', '/me/entitlements');
    expect(r.body).toMatchObject({
      plan: 'free', source: null,
      features: { ai_mock_interviews: false, expeditions: false, unlimited_freezes: false, sprint_mode: false },
      limits: { maxFreezes: 2 },
    });
  });

  it('a signed Stripe event grants pro; a tampered or old signature does not', async () => {
    const h = await mk();
    const body = stripeEvent('evt_1');
    const hdr = { 'stripe-signature': await sign(body) };
    expect((await h.raw('POST', '/webhooks/stripe', body + ' ', hdr)).status).toBe(400);
    expect((await h.raw('POST', '/webhooks/stripe', body, { 'stripe-signature': await sign(body, undefined, 'other') })).status).toBe(400);
    expect((await h.raw('POST', '/webhooks/stripe', body, { 'stripe-signature': await sign(body, Math.floor(NOW / 1000) - 3600) })).status).toBe(400);
    expect((await h.raw('POST', '/webhooks/stripe', body, {})).status).toBe(400);
    expect((await h.call('ada', 'GET', '/me/entitlements')).body.plan).toBe('free');
    const ok = await h.raw('POST', '/webhooks/stripe', body, hdr);
    expect(ok).toMatchObject({ status: 200, body: { status: 'applied' } });
    const e = await h.call('ada', 'GET', '/me/entitlements');
    expect(e.body).toMatchObject({ plan: 'pro', source: 'stripe', features: { sprint_mode: true, expeditions: true }, limits: { maxFreezes: null } });
  });

  it('is idempotent by event id and ignores stale events', async () => {
    const h = await mk();
    const first = stripeEvent('evt_a');
    expect((await h.raw('POST', '/webhooks/stripe', first, { 'stripe-signature': await sign(first) })).body.status).toBe('applied');
    expect((await h.raw('POST', '/webhooks/stripe', first, { 'stripe-signature': await sign(first) })).body.status).toBe('duplicate');
    expect(h.db.table('billing_events')).toHaveLength(1);
    const old = stripeEvent('evt_old', { created: Math.floor(NOW / 1000) - 1000 }, { status: 'canceled' });
    expect((await h.raw('POST', '/webhooks/stripe', old, { 'stripe-signature': await sign(old) })).body.status).toBe('stale');
    expect((await h.call('ada', 'GET', '/me/entitlements')).body.plan).toBe('pro');
    const del = stripeEvent('evt_del', { type: 'customer.subscription.deleted', created: Math.floor(NOW / 1000) + 5 });
    expect((await h.raw('POST', '/webhooks/stripe', del, { 'stripe-signature': await sign(del) })).body.status).toBe('applied');
    expect((await h.call('ada', 'GET', '/me/entitlements')).body.plan).toBe('free');
  });

  it('a failed apply can be retried', async () => {
    const h = await mk();
    const body = stripeEvent('evt_fail');
    const real = h.db.upsert.bind(h.db);
    let boom = true;
    h.db.upsert = async (...a) => { if (boom) { boom = false; throw new Error('db down'); } return real(...a); };
    const hdr = { 'stripe-signature': await sign(body) };
    expect((await h.raw('POST', '/webhooks/stripe', body, hdr)).status).toBe(500);
    expect((await h.raw('POST', '/webhooks/stripe', body, hdr)).body.status).toBe('applied');
  });

  it('ignores events for unknown users and other types, and needs its secret', async () => {
    const h = await mk();
    const stranger = stripeEvent('evt_x', {}, { metadata: { user_id: '00000000-0000-4000-8000-0000000000ee' } });
    expect((await h.raw('POST', '/webhooks/stripe', stranger, { 'stripe-signature': await sign(stranger) })).body.status).toBe('ignored');
    const other = stripeEvent('evt_y', { type: 'invoice.paid' });
    expect((await h.raw('POST', '/webhooks/stripe', other, { 'stripe-signature': await sign(other) })).body.status).toBe('ignored');
    const bare = await harness();
    expect((await bare.raw('POST', '/webhooks/stripe', '{}', {})).status).toBe(503);
    expect((await bare.raw('POST', '/webhooks/revenuecat', '{}', {})).status).toBe(503);
  });

  const rcBody = (id: string, over: Record<string, unknown> = {}) =>
    JSON.stringify({ api_version: '1.0', event: { id, type: 'INITIAL_PURCHASE', app_user_id: USERS.bo, store: 'APP_STORE', event_timestamp_ms: NOW, expiration_at_ms: NOW + 30 * D, ...over } });

  it('RevenueCat: HMAC signature or configured authorization header, then grant, expire', async () => {
    const h = await mk();
    const body = rcBody('rc_1');
    const { hmacSha256Hex } = await import('../src');
    expect((await h.raw('POST', '/webhooks/revenuecat', body, { 'x-revenuecat-signature': 'deadbeef' })).status).toBe(400);
    expect((await h.raw('POST', '/webhooks/revenuecat', body, { authorization: 'Bearer wrong' })).status).toBe(400);
    expect((await h.raw('POST', '/webhooks/revenuecat', body, { 'x-revenuecat-signature': await hmacSha256Hex(RC_SECRET, body) })).body.status).toBe('applied');
    expect((await h.call('bo', 'GET', '/me/entitlements')).body).toMatchObject({ plan: 'pro', source: 'app_store' });
    const play = rcBody('rc_2', { store: 'PLAY_STORE', event_timestamp_ms: NOW + 1000, type: 'RENEWAL' });
    expect((await h.raw('POST', '/webhooks/revenuecat', play, { authorization: `Bearer ${RC_SECRET}` })).body.status).toBe('applied');
    expect((await h.call('bo', 'GET', '/me/entitlements')).body.source).toBe('play');
    const cancel = rcBody('rc_3', { type: 'CANCELLATION', event_timestamp_ms: NOW + 2000 });
    expect((await h.raw('POST', '/webhooks/revenuecat', cancel, { authorization: RC_SECRET })).body.status).toBe('ignored');
    expect((await h.call('bo', 'GET', '/me/entitlements')).body.plan).toBe('pro');
    const expire = rcBody('rc_4', { type: 'EXPIRATION', event_timestamp_ms: NOW + 3000, expiration_at_ms: NOW });
    expect((await h.raw('POST', '/webhooks/revenuecat', expire, { authorization: RC_SECRET })).body.status).toBe('applied');
    expect((await h.call('bo', 'GET', '/me/entitlements')).body.plan).toBe('free');
  });

  it('expired entitlements count as free and pro users get pro AI quotas', async () => {
    const { DbEntitlementProvider, QUOTA_TIERS, limitFor } = await import('../src');
    const h = await mk();
    const provider = new DbEntitlementProvider(h.db);
    await h.db.insert('entitlements', { user_id: USERS.ada, plan: 'pro', source: 'stripe', expires_at: new Date(NOW + D).toISOString(), provider_event_at: null });
    const pro = await provider.entitlementFor(USERS.ada, NOW);
    expect(pro.tier).toBe('pro');
    expect(limitFor(pro, 'interview_start')).toBe(QUOTA_TIERS.pro.interview_start);
    expect((await provider.entitlementFor(USERS.ada, NOW + 2 * D)).tier).toBe('free');
    expect((await provider.entitlementFor(USERS.bo, NOW)).tier).toBe('free');
    const layered = new DbEntitlementProvider(h.db, { entitlementFor: async () => ({ tier: 'free', limits: { hint: 7 } }) });
    expect(await layered.entitlementFor(USERS.ada, NOW)).toEqual({ tier: 'pro', limits: { hint: 7 } });
  });

  it('requireFeature answers 402 for free players', async () => {
    const { requireFeature } = await import('../src');
    const h = await mk();
    expect(await requireFeature(h.db, USERS.ada, 'sprint_mode', NOW)).toMatchObject({ status: 402 });
    await h.db.insert('entitlements', { user_id: USERS.ada, plan: 'pro', source: 'play', expires_at: null });
    expect(await requireFeature(h.db, USERS.ada, 'sprint_mode', NOW)).toBeNull();
  });
});

describe('friends and blocks', () => {
  async function befriend(h: Harness, from: 'ada' | 'bo' | 'cy', to: 'ada' | 'bo' | 'cy') {
    const code = (await h.call(to, 'GET', '/friends/code')).body.code as string;
    const r = await h.call(from, 'POST', '/friends/requests', { code });
    const inc = await h.call(to, 'GET', '/friends/requests');
    await h.call(to, 'POST', `/friends/requests/${inc.body.incoming[0].id}/accept`);
    return r;
  }

  it('request by code, accept, list with weekly XP and streak only', async () => {
    const h = await harness();
    await giveProgress(h, 'bo', { xp: 80, levels: 2 });
    await giveProgress(h, 'bo', { xp: 500, levels: 1, daysBack: 1 }); // Sunday: counts for the streak, not for this week's XP
    const code = (await h.call('bo', 'GET', '/friends/code')).body.code;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect((await h.call('bo', 'GET', '/friends/code')).body.code).toBe(code);
    expect((await h.call('ada', 'POST', '/friends/requests', { code: code.toLowerCase().replace(/(....)(....)/, '$1-$2') })).status).toBe(201);
    expect((await h.call('ada', 'POST', '/friends/requests', { code })).status).toBe(409);
    expect((await h.call('ada', 'POST', '/friends/requests', { code: 'ZZZZZZZZ' })).status).toBe(404);
    expect((await h.call('bo', 'POST', '/friends/requests', { code })).body.error).toBe('own_code');
    const inc = await h.call('bo', 'GET', '/friends/requests');
    expect(inc.body.incoming).toEqual([{ id: expect.any(String), displayName: 'Ada', createdAt: expect.any(String) }]);
    expect((await h.call('ada', 'POST', `/friends/requests/${inc.body.incoming[0].id}/accept`)).status).toBe(404); // not the addressee
    expect((await h.call('bo', 'POST', `/friends/requests/${inc.body.incoming[0].id}/accept`)).status).toBe(200);
    const list = await h.call('ada', 'GET', '/friends');
    expect(list.body.friends).toEqual([{ id: expect.any(String), displayName: 'Bo', weeklyXp: 160, streak: 2 }]);
    const text = JSON.stringify(list.body);
    expect(text).not.toContain(USERS.bo);
    expect(text).not.toMatch(/@/);
    expect((await h.call('bo', 'GET', '/friends')).body.friends[0].displayName).toBe('Ada');
  });

  it('a crossed request becomes a friendship; decline and remove delete the row', async () => {
    const h = await harness();
    const a = (await h.call('ada', 'GET', '/friends/code')).body.code;
    const b = (await h.call('bo', 'GET', '/friends/code')).body.code;
    await h.call('ada', 'POST', '/friends/requests', { code: b });
    expect((await h.call('bo', 'POST', '/friends/requests', { code: a })).body.status).toBe('accepted');
    const fid = (await h.call('ada', 'GET', '/friends')).body.friends[0].id;
    expect((await h.call('cy', 'DELETE', `/friends/${fid}`)).status).toBe(404);
    expect((await h.call('ada', 'DELETE', `/friends/${fid}`)).status).toBe(200);
    expect((await h.call('bo', 'GET', '/friends')).body.friends).toEqual([]);
    await h.call('ada', 'POST', '/friends/requests', { code: b });
    const inc = await h.call('bo', 'GET', '/friends/requests');
    expect((await h.call('bo', 'POST', `/friends/requests/${inc.body.incoming[0].id}/decline`)).body.status).toBe('declined');
    expect(h.db.table('friendships')).toHaveLength(0);
  });

  it('blocking removes the friendship and stops requests both ways, without exposing ids', async () => {
    const h = await harness();
    await befriend(h, 'ada', 'bo');
    const fid = (await h.call('ada', 'GET', '/friends')).body.friends[0].id;
    expect((await h.call('ada', 'POST', '/blocks', { friendshipId: fid })).status).toBe(201);
    expect((await h.call('ada', 'POST', '/blocks', { friendshipId: fid })).status).toBe(404); // friendship is gone
    expect((await h.call('ada', 'GET', '/friends')).body.friends).toEqual([]);
    const aCode = (await h.call('ada', 'GET', '/friends/code')).body.code;
    const bCode = (await h.call('bo', 'GET', '/friends/code')).body.code;
    expect((await h.call('bo', 'POST', '/friends/requests', { code: aCode })).status).toBe(404);
    expect((await h.call('ada', 'POST', '/friends/requests', { code: bCode })).status).toBe(404);
    const list = await h.call('ada', 'GET', '/blocks');
    expect(list.body.blocks).toEqual([{ id: expect.any(String), displayName: 'Bo', createdAt: expect.any(String) }]);
    expect((await h.call('ada', 'DELETE', `/blocks/${list.body.blocks[0].id}`)).status).toBe(200);
    expect((await h.call('ada', 'POST', '/friends/requests', { code: bCode })).status).toBe(201);
    expect((await h.call('ada', 'POST', '/blocks', { friendshipId: fid, reviewId: fid })).status).toBe(400);
  });
});

describe('guilds', () => {
  it('create, join by code, weekly XP board, one guild per player', async () => {
    const h = await harness();
    await giveProgress(h, 'ada', { xp: 30 });
    await giveProgress(h, 'bo', { xp: 90 });
    const made = await h.call('ada', 'POST', '/guilds', { name: 'Cache Money' });
    expect(made.status).toBe(201);
    const code = made.body.joinCode as string;
    expect((await h.call('ada', 'POST', '/guilds', { name: 'Second' })).body.error).toBe('already_in_guild');
    expect((await h.call('bo', 'POST', '/guilds/join', { code: 'ZZZZZZZZ' })).status).toBe(404);
    expect((await h.call('bo', 'POST', '/guilds/join', { code })).status).toBe(201);
    expect((await h.call('bo', 'POST', '/guilds/join', { code })).body.error).toBe('already_in_guild');
    const mine = await h.call('ada', 'GET', '/guilds/mine');
    expect(mine.body.guild).toMatchObject({ name: 'Cache Money', role: 'owner', size: 2, maxSize: 30, totalWeeklyXp: 120 });
    expect(mine.body.guild.board.map((b: { displayName: string; weeklyXp: number; rank: number }) => [b.rank, b.displayName, b.weeklyXp])).toEqual([[1, 'Bo', 90], [2, 'Ada', 30]]);
    expect(JSON.stringify(mine.body)).not.toContain(USERS.bo);
    expect((await h.call('cy', 'GET', '/guilds/mine')).body.guild).toBeNull();
  });

  it('enforces the max size, names, and owner powers; the owner leaving passes the guild on', async () => {
    const h = await harness();
    expect((await h.call('ada', 'POST', '/guilds', { name: 'ab' })).status).toBe(422);
    expect((await h.call('ada', 'POST', '/guilds', { name: 'visit spam.xyz' })).status).toBe(422);
    const code = (await h.call('ada', 'POST', '/guilds', { name: 'Small Guild' })).body.joinCode;
    await h.db.update('guilds', {}, { max_size: 2 });
    expect((await h.call('bo', 'POST', '/guilds/join', { code })).status).toBe(201);
    expect((await h.call('cy', 'POST', '/guilds/join', { code })).body.error).toBe('guild_full');
    const board = (await h.call('ada', 'GET', '/guilds/mine')).body.guild.board;
    const boId = board.find((b: { displayName: string }) => b.displayName === 'Bo').memberId;
    expect((await h.call('bo', 'DELETE', `/guilds/members/${board[0].memberId}`)).status).toBe(404); // not the owner
    expect((await h.call('ada', 'POST', '/guilds/leave')).status).toBe(200);
    expect((await h.call('bo', 'GET', '/guilds/mine')).body.guild.role).toBe('owner');
    expect((await h.call('cy', 'POST', '/guilds/join', { code })).status).toBe(201);
    expect((await h.call('bo', 'DELETE', `/guilds/members/${boId}`)).status).toBe(400); // cannot kick self
    const cyMember = (await h.call('bo', 'GET', '/guilds/mine')).body.guild.board.find((b: { displayName: string }) => b.displayName === 'Cy').memberId;
    expect((await h.call('bo', 'DELETE', `/guilds/members/${cyMember}`)).status).toBe(200);
    await h.call('bo', 'POST', '/guilds/leave');
    expect(h.db.table('guilds')).toHaveLength(0);
  });
});

describe('community reviews and moderation', () => {
  const ratings = { clarity: 4, scalability: 3, reliability: 5, cost: 2 };
  const review = (h: Harness, user: 'bo' | 'cy' | 'di', reqId: string, over: Record<string, unknown> = {}) =>
    h.call(user, 'POST', `/reviews/requests/${reqId}/reviews`, { ratings, text: 'Nice cache placement, but the database is a single point of failure.', ...over });
  async function requested(h: Harness) {
    const { id, token } = await shared(h);
    const r = await h.call('ada', 'POST', '/reviews/requests', { blueprintId: id, note: 'Is my cache in the right place?' });
    expect(r.status).toBe(201);
    return { bp: id, token, req: r.body.id as string };
  }

  it('request, feed, structured review, owner sees averages and reviewer names', async () => {
    const h = await harness();
    const { req, token } = await requested(h);
    expect((await h.call('ada', 'POST', '/reviews/requests', { blueprintId: (await saved(h)) })).body.error).toBe('not_shared');
    expect((await h.call('ada', 'POST', '/reviews/requests', { blueprintId: (await h.call('ada', 'GET', '/blueprints')).body.blueprints.find((b: { shared: boolean }) => b.shared).id })).body.error).toBe('already_open');
    const feed = await h.call('bo', 'GET', '/reviews/requests/open');
    expect(feed.body.requests).toEqual([expect.objectContaining({ id: req, authorName: 'Ada', shareToken: token, reviewCount: 0, reviewedByMe: false })]);
    expect((await h.call('ada', 'GET', '/reviews/requests/open')).body.requests).toEqual([]);
    expect((await review(h, 'bo', req)).status).toBe(201);
    expect((await review(h, 'bo', req)).body.error).toBe('already_reviewed');
    expect((await h.call('ada', 'POST', `/reviews/requests/${req}/reviews`, { ratings, text: 'my own is great, honestly' })).body.error).toBe('own_request');
    await review(h, 'cy', req, { ratings: { ...ratings, cost: 4 } });
    const mine = await h.call('ada', 'GET', '/reviews/requests/mine');
    expect(mine.body.requests[0]).toMatchObject({ id: req, status: 'open', average: { clarity: 4, scalability: 3, reliability: 5, cost: 3 } });
    expect(mine.body.requests[0].reviews.map((r: { reviewerName: string }) => r.reviewerName)).toEqual(['Bo', 'Cy']);
    expect(JSON.stringify(mine.body)).not.toContain(USERS.bo);
    expect((await h.call('bo', 'GET', '/reviews/requests/open')).body.requests[0].reviewedByMe).toBe(true);
  });

  it('validates ratings and text, and applies the filter and the minor hook', async () => {
    const h = await harness();
    const { req } = await requested(h);
    expect((await review(h, 'bo', req, { ratings: { ...ratings, cost: 6 } })).status).toBe(400);
    expect((await review(h, 'bo', req, { ratings: { clarity: 3 } })).status).toBe(400);
    expect((await review(h, 'bo', req, { text: 'too short' })).status).toBe(422);
    expect((await review(h, 'bo', req, { text: 'x'.repeat(1001) })).status).toBe(422);
    expect((await review(h, 'bo', req, { text: 'read my blog at http://spam.example please' })).body.error).toBe('link_not_allowed');
    expect((await review(h, 'bo', req, { text: 'this is a shit design honestly' })).body.error).toBe('language_not_allowed');
    expect(h.db.table('design_reviews')).toHaveLength(0);
    const strict = await harness({ hooks: { canPostFreeText: async (u) => u !== USERS.bo, extraTextCheck: async (t) => (t.includes('banana') ? 'No bananas.' : null) } });
    const r2 = await requested(strict);
    expect((await review(strict, 'bo', r2.req)).body.error).toBe('free_text_not_allowed');
    expect((await review(strict, 'cy', r2.req, { text: 'banana banana banana banana' })).body.error).toBe('language_not_allowed');
    expect((await review(strict, 'cy', r2.req)).status).toBe(201);
  });

  it('three different reporters hide a review; a moderator can restore it for good', async () => {
    const h = await harness();
    const { req } = await requested(h);
    const rev = (await review(h, 'bo', req)).body.id as string;
    const report = (u: 'ada' | 'cy' | 'di' | 'bo', id = rev) => h.call(u, 'POST', '/reports', { targetType: 'review', targetId: id, reason: 'abuse', note: 'rude' });
    expect((await report('bo')).body.error).toBe('own_content');
    expect((await report('ada')).body.status).toBe('received');
    expect((await report('ada')).body.status).toBe('already_reported');
    await report('cy');
    expect(h.db.table('design_reviews')[0]!.hidden).toBe(false);
    await report('di');
    expect(h.db.table('design_reviews')[0]!.hidden).toBe(true);
    expect((await h.call('ada', 'GET', '/reviews/requests/mine')).body.requests[0].reviews).toEqual([]);

    expect((await h.call('ada', 'GET', '/moderation/queue')).status).toBe(404);
    const q = await h.call('mod', 'GET', '/moderation/queue');
    expect(q.body.items).toEqual([expect.objectContaining({ targetType: 'review', targetId: rev, hidden: true, reportCount: 3, reasons: ['abuse'] })]);
    expect((await h.call('ada', 'POST', '/moderation/decisions', { targetType: 'review', targetId: rev, action: 'restore' })).status).toBe(404);
    expect((await h.call('mod', 'POST', '/moderation/decisions', { targetType: 'review', targetId: rev, action: 'restore' })).body.status).toBe('restored');
    expect((await h.call('ada', 'GET', '/reviews/requests/mine')).body.requests[0].reviews).toHaveLength(1);
    await h.db.insert('reports', { id: 'r9', reporter_id: 'x', target_type: 'review', target_id: rev, reason: 'spam', note: '' });
    await h.db.insert('reports', { id: 'r10', reporter_id: 'y', target_type: 'review', target_id: rev, reason: 'spam', note: '' });
    const again = await h.call('di', 'POST', '/reports', { targetType: 'review', targetId: rev, reason: 'other' });
    expect(again.status).toBe(200);
    expect(h.db.table('design_reviews')[0]!.hidden).toBe(false); // a moderator already decided
    expect((await h.call('mod', 'GET', '/moderation/queue')).body.items).toEqual([]);
  });

  it('reports hide a shared blueprint (link dies) and a moderator removal is permanent', async () => {
    const h = await harness({ autoHideAfter: 2 });
    const { id, token } = await shared(h);
    const rep = (u: 'bo' | 'cy') => h.call(u, 'POST', '/reports', { targetType: 'blueprint', targetId: token, reason: 'offensive' });
    await rep('bo');
    expect((await h.call(null, 'GET', `/shared/${token}`)).status).toBe(200);
    await rep('cy');
    expect((await h.call(null, 'GET', `/shared/${token}`)).status).toBe(404);
    expect((await h.call('ada', 'GET', '/blueprints')).body.blueprints[0].hidden).toBe(true);
    expect((await h.call('mod', 'POST', '/moderation/decisions', { targetType: 'blueprint', targetId: id, action: 'remove' })).body.status).toBe('removed');
    expect((await h.call('mod', 'POST', '/moderation/decisions', { targetType: 'blueprint', targetId: id, action: 'restore' })).status).toBe(200);
    expect((await h.call('ada', 'POST', `/blueprints/${id}/share`)).status).toBe(200);
    expect((await h.call('ada', 'POST', '/reports', { targetType: 'blueprint', targetId: token, reason: 'spam' })).status).toBe(404);
    expect((await h.call('ada', 'POST', '/reports', { targetType: 'review', targetId: 'nope', reason: 'spam' })).status).toBe(404);
    expect((await h.call('ada', 'POST', '/reports', { targetType: 'review', targetId: id, reason: 'bogus' })).status).toBe(400);
  });

  it('blocked authors disappear from the feed and cannot be reviewed', async () => {
    const h = await harness();
    const { req, token } = await requested(h);
    await h.call('bo', 'POST', '/blocks', { shareToken: token });
    expect((await h.call('bo', 'GET', '/reviews/requests/open')).body.requests).toEqual([]);
    expect((await review(h, 'bo', req)).status).toBe(404);
    expect((await h.call('bo', 'POST', `/shared/${token}/remix`, {})).status).toBe(404);
    expect((await review(h, 'cy', req)).status).toBe(201);
    await h.call('ada', 'POST', '/blocks', { reviewId: (await h.call('ada', 'GET', '/reviews/requests/mine')).body.requests[0].reviews[0].id });
    expect((await h.call('ada', 'GET', '/reviews/requests/mine')).body.requests[0].reviews).toEqual([]);
  });

  it('closing a request or unsharing stops new reviews', async () => {
    const h = await harness();
    const { req, bp } = await requested(h);
    await h.call('ada', 'POST', `/reviews/requests/${req}/close`);
    expect((await review(h, 'bo', req)).body.error).toBe('request_closed');
    expect((await h.call('bo', 'POST', `/reviews/requests/${req}/close`)).status).toBe(404);
    const r2 = await requested(h);
    await h.call('ada', 'POST', `/blueprints/${r2.bp}/unshare`);
    expect((await review(h, 'bo', r2.req)).status).toBe(404);
    expect(bp).toBeDefined();
  });
});

describe('teams', () => {
  async function team(h: Harness, seats = 3) {
    const t = await h.call('ada', 'POST', '/teams', { name: 'Acme Platform' });
    expect(t.status).toBe(201);
    if (seats) await h.db.update('orgs', { id: t.body.id }, { seats, plan_expires_at: new Date(NOW + 30 * D).toISOString() });
    return t.body.id as string;
  }
  const emails = { bo: 'bo@acme.test', cy: 'cy@acme.test' };

  it('a new team has no plan: invites need billing to set seats', async () => {
    const h = await harness();
    const id = await team(h, 0);
    expect((await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.bo })).body.error).toBe('team_plan_inactive');
    expect((await h.call('ada', 'GET', '/me/entitlements')).body.plan).toBe('free'); // creating a team is not a free upgrade
  });

  it('invite by email token: stored hashed, mailed once, accepted once, seats enforced', async () => {
    const h = await harness();
    const id = await team(h, 2);
    const inv = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: 'Bo@Acme.test' });
    expect(inv.status).toBe(201);
    expect(inv.body).not.toHaveProperty('token'); // mailer present
    const [mail] = h.mails;
    expect(mail!.email).toBe('Bo@Acme.test');
    const stored = JSON.stringify(h.db.table('org_invites'));
    expect(stored).not.toContain(mail!.token);
    expect(stored.toLowerCase()).not.toContain('acme.test');
    expect(h.db.table('org_invites')[0]!.token_hash).toHaveLength(64);
    expect((await h.call('ada', 'POST', `/teams/${id}/invites`, { email: 'bo@acme.test' })).body.error).toBe('already_invited');
    expect((await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.cy })).body.error).toBe('no_seats'); // admin + pending invite fill 2 seats
    expect((await h.call('bo', 'POST', '/teams/invites/accept', { token: 'x'.repeat(40) })).status).toBe(404);
    const ok = await h.call('bo', 'POST', '/teams/invites/accept', { token: mail!.token });
    expect(ok.body).toMatchObject({ id, name: 'Acme Platform' });
    expect((await h.call('cy', 'POST', '/teams/invites/accept', { token: mail!.token })).status).toBe(404);
    expect((await h.call('bo', 'GET', '/teams')).body.teams[0]).toMatchObject({ role: 'member', planActive: true, memberCount: 2 });
    expect((await h.call('bo', 'GET', '/teams')).body.teams[0]).not.toHaveProperty('seats');
  });

  it('without a mailer the admin gets the token; the email check applies when known', async () => {
    const h = await harness({ mailer: undefined, userEmail: async (u) => (u === USERS.bo ? 'bo@acme.test' : 'cy@acme.test') });
    const id = await team(h);
    const inv = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: 'bo@acme.test' });
    expect(inv.body.token).toHaveLength(43);
    expect((await h.call('cy', 'POST', '/teams/invites/accept', { token: inv.body.token })).status).toBe(404);
    expect((await h.call('bo', 'POST', '/teams/invites/accept', { token: inv.body.token })).status).toBe(200);
    expect((await h.call('ada', 'POST', `/teams/${id}/invites`, { email: 'nope' })).status).toBe(400);
  });

  it('invites expire and can be revoked', async () => {
    const h = await harness({ mailer: undefined });
    const id = await team(h);
    const inv = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.bo });
    expect((await h.call('ada', 'GET', `/teams/${id}/invites`)).body.invites).toHaveLength(1);
    expect((await h.call('bo', 'GET', `/teams/${id}/invites`)).status).toBe(404);
    expect((await h.call('ada', 'DELETE', `/teams/${id}/invites/${inv.body.id}`)).status).toBe(200);
    expect((await h.call('bo', 'POST', '/teams/invites/accept', { token: inv.body.token })).status).toBe(404);
    const inv2 = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.cy });
    h.clock.now += 8 * D;
    expect((await h.call('cy', 'POST', '/teams/invites/accept', { token: inv2.body.token })).status).toBe(404);
  });

  it('progress dashboard is for admins only and has no emails or ids', async () => {
    const h = await harness({ mailer: undefined });
    const id = await team(h);
    const inv = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.bo });
    await h.call('bo', 'POST', '/teams/invites/accept', { token: inv.body.token });
    await giveProgress(h, 'bo', { levels: 3, xp: 40, daysBack: 2 });
    await h.events.insertEvents(USERS.bo, [{ id: '00000000-0000-4000-8000-0000000b0001', type: 'ConceptApplied', at: NOW - 2 * D, conceptId: 'cache', context: 'build', correct: true } as never], NOW);
    const r = await h.call('ada', 'GET', `/teams/${id}/progress`);
    expect(r.status).toBe(200);
    const bo = r.body.members.find((m: { displayName: string }) => m.displayName === 'Bo');
    expect(bo).toMatchObject({ levelsDone: 3, role: 'member', lastActiveAt: new Date(NOW - 2 * D).toISOString() });
    expect(bo.readiness).toBeGreaterThanOrEqual(0);
    expect(r.body.members.find((m: { displayName: string }) => m.displayName === 'Ada')).toMatchObject({ levelsDone: 0, lastActiveAt: null, role: 'admin' });
    expect(r.body.summary).toMatchObject({ memberCount: 2, activeLast7Days: 1, averageLevelsDone: 1.5 });
    const text = JSON.stringify(r.body);
    expect(text).not.toContain(USERS.bo);
    expect(text).not.toContain('acme.test');
    expect((await h.call('bo', 'GET', `/teams/${id}/progress`)).status).toBe(404);
    expect((await h.call('cy', 'GET', `/teams/${id}/progress`)).status).toBe(404);
    expect((await h.call('ada', 'GET', '/teams/not-a-uuid/progress')).status).toBe(404);
    const custom = await harness({ readiness: () => 77 });
    const cid = await team(custom);
    expect((await custom.call('ada', 'GET', `/teams/${cid}/progress`)).body.members[0].readiness).toBe(77);
  });

  it('seats grant pro through the team entitlement, oldest members first, until the plan ends', async () => {
    const h = await harness({ mailer: undefined });
    const id = await team(h, 2);
    const inv = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.bo });
    h.clock.now += 1000;
    await h.call('bo', 'POST', '/teams/invites/accept', { token: inv.body.token });
    expect((await h.call('bo', 'GET', '/me/entitlements')).body).toMatchObject({ plan: 'pro', source: 'team', features: { sprint_mode: true } });
    expect((await h.call('cy', 'GET', '/me/entitlements')).body.plan).toBe('free');
    const { DbEntitlementProvider } = await import('../src');
    expect((await new DbEntitlementProvider(h.db).entitlementFor(USERS.bo, h.clock.now)).tier).toBe('pro');
    await h.db.update('orgs', { id }, { seats: 1 });
    expect((await h.call('bo', 'GET', '/me/entitlements')).body.plan).toBe('free'); // admin joined first
    expect((await h.call('ada', 'GET', '/me/entitlements')).body.plan).toBe('pro');
    await h.db.update('orgs', { id }, { seats: 2 });
    h.clock.now += 31 * D;
    expect((await h.call('bo', 'GET', '/me/entitlements')).body.plan).toBe('free');
  });

  it('keeps one admin, supports role changes and leaving, and the Stripe org subscription sets seats', async () => {
    const h = await harness({ mailer: undefined, stripeWebhookSecret: 's' });
    const id = await team(h, 3);
    const inv = await h.call('ada', 'POST', `/teams/${id}/invites`, { email: emails.bo });
    await h.call('bo', 'POST', '/teams/invites/accept', { token: inv.body.token });
    const members = (await h.call('ada', 'GET', `/teams/${id}/members`)).body.members;
    const adaM = members.find((m: { isMe: boolean }) => m.isMe).memberId;
    const boM = members.find((m: { isMe: boolean }) => !m.isMe).memberId;
    expect((await h.call('ada', 'POST', `/teams/${id}/leave`)).body.error).toBe('last_admin');
    expect((await h.call('ada', 'POST', `/teams/${id}/members/${adaM}/role`, { role: 'member' })).body.error).toBe('last_admin');
    expect((await h.call('bo', 'POST', `/teams/${id}/members/${boM}/role`, { role: 'admin' })).status).toBe(404);
    expect((await h.call('ada', 'POST', `/teams/${id}/members/${boM}/role`, { role: 'admin' })).status).toBe(200);
    expect((await h.call('ada', 'POST', `/teams/${id}/leave`)).status).toBe(200);
    expect((await h.call('bo', 'DELETE', `/teams/${id}/members/${boM}`)).body.error).toBe('last_admin');

    const { hmacSha256Hex } = await import('../src');
    const t = Math.floor(NOW / 1000);
    const body = JSON.stringify({ id: 'evt_org', type: 'customer.subscription.created', created: t, data: { object: { status: 'active', quantity: 25, current_period_end: t + 86400 * 30, metadata: { org_id: id } } } });
    const res = await h.raw('POST', '/webhooks/stripe', body, { 'stripe-signature': `t=${t},v1=${await hmacSha256Hex('s', `${t}.${body}`)}` });
    expect(res.body.status).toBe('applied');
    expect(h.db.table('orgs')[0]).toMatchObject({ seats: 25 });
  });
});

describe('account export and deletion', () => {
  it('exports everything of mine as JSON and nothing of anyone else', async () => {
    const h = await harness();
    await giveProgress(h, 'ada', { levels: 2 });
    const { token } = await shared(h);
    await h.call('ada', 'POST', '/guilds', { name: 'Cache Money' });
    const bCode = (await h.call('bo', 'GET', '/friends/code')).body.code;
    await h.call('ada', 'POST', '/friends/requests', { code: bCode });
    await h.call('bo', 'POST', '/shared/' + token + '/remix', {});
    const r = await h.call('ada', 'GET', '/account/export');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ format: 1, profile: [{ user_id: USERS.ada, display_name: 'Ada' }], guildMembership: [{ role: 'owner' }] });
    expect(r.body.blueprints).toHaveLength(1);
    expect(r.body.progress.events).toHaveLength(2);
    expect(r.body.friendships).toEqual([{ status: 'pending', direction: 'sent', with: 'Bo', createdAt: expect.any(String) }]);
    const text = JSON.stringify(r.body);
    expect(text).not.toContain(USERS.bo);
    expect((await h.call(null, 'GET', '/account/export')).status).toBe(401);
  });

  it('delete needs the exact confirmation and the auth hook', async () => {
    const h = await harness();
    expect((await h.call('ada', 'DELETE', '/account', {})).status).toBe(400);
    expect((await h.call('ada', 'DELETE', '/account', { confirm: 'yes' })).status).toBe(400);
    const none = await harness({ deleteAuthUser: undefined });
    expect((await none.call('ada', 'DELETE', '/account', { confirm: 'DELETE MY ACCOUNT' })).status).toBe(501);
  });

  it('delete wipes my rows, anonymises my reviews, credits and reports, and removes the auth user', async () => {
    const h = await harness();
    // ada owns a shared blueprint that bo remixed; ada reviews bo's blueprint; ada is in a guild and has friends
    const mine = await shared(h, 'ada');
    const theirs = await shared(h, 'bo');
    const remix = (await h.call('bo', 'POST', `/shared/${mine.token}/remix`, {})).body.id as string;
    const rq = (await h.call('bo', 'POST', '/reviews/requests', { blueprintId: theirs.id })).body.id;
    const rev = await h.call('ada', 'POST', `/reviews/requests/${rq}/reviews`, { ratings: { clarity: 5, scalability: 5, reliability: 5, cost: 5 }, text: 'Great design, loved the cache layer.' });
    expect(rev.status).toBe(201);
    await h.call('ada', 'POST', '/reports', { targetType: 'blueprint', targetId: theirs.token, reason: 'spam' });
    await h.call('ada', 'POST', '/guilds', { name: 'Cache Money' });
    await h.call('bo', 'POST', '/friends/requests', { code: (await h.call('ada', 'GET', '/friends/code')).body.code });
    await h.call('ada', 'POST', '/blocks', { shareToken: theirs.token });
    await h.db.insert('entitlements', { user_id: USERS.ada, plan: 'pro', source: 'stripe', expires_at: null });
    await giveProgress(h, 'ada');

    const del = await h.call('ada', 'DELETE', '/account', { confirm: 'DELETE MY ACCOUNT' });
    expect(del).toMatchObject({ status: 200, body: { deleted: true } });
    expect(h.deleted).toEqual([USERS.ada]);
    for (const t of ['blueprints', 'guilds', 'guild_members', 'social_profiles', 'entitlements', 'blocks', 'friendships']) {
      expect(h.db.table(t).filter((r) => JSON.stringify(r).includes(USERS.ada) || r.id === mine.id)).toEqual([]);
    }
    // bo's own things survive
    expect(h.db.table('blueprints').map((b) => b.id).sort()).toEqual([remix, theirs.id].sort());
    const kept = h.db.table('design_reviews');
    expect(kept).toHaveLength(1);
    expect(kept[0]!.reviewer_id).toBeNull();
    expect(h.db.table('reports')[0]!.reporter_id).toBeNull();
    const view = await h.call('bo', 'GET', '/reviews/requests/mine');
    expect(view.body.requests[0].reviews[0].reviewerName).toBe('Former citizen');
    expect(JSON.stringify(view.body)).not.toContain('Ada');
    const remixView = await h.call('bo', 'GET', `/blueprints/${remix}`);
    expect(remixView.body.remixedFrom).toBe('Former citizen');
    expect(JSON.stringify(h.db.tables)).not.toContain(USERS.ada);
  });

  it('a last admin with teammates must hand over first; a solo team closes with the account', async () => {
    const h = await harness({ mailer: undefined });
    const t = (await h.call('ada', 'POST', '/teams', { name: 'Solo Team' })).body.id as string;
    await h.db.update('orgs', { id: t }, { seats: 3, plan_expires_at: new Date(NOW + D).toISOString() });
    const inv = await h.call('ada', 'POST', `/teams/${t}/invites`, { email: 'bo@acme.test' });
    await h.call('bo', 'POST', '/teams/invites/accept', { token: inv.body.token });
    const body = { confirm: 'DELETE MY ACCOUNT' };
    expect((await h.call('ada', 'DELETE', '/account', body)).body.error).toBe('transfer_admin');
    expect(h.deleted).toEqual([]);
    expect((await h.call('bo', 'DELETE', '/account', body)).status).toBe(200);
    expect((await h.call('ada', 'DELETE', '/account', body)).status).toBe(200);
    expect(h.db.table('orgs')).toHaveLength(0);
    expect(h.db.table('org_invites')).toHaveLength(0);
  });
});

describe('routing', () => {
  it('ignores other paths, rejects wrong methods, bad tokens and bad JSON, and mounts under /functions/v1', async () => {
    const h = await harness();
    const handler = (await import('../src')).createCommunityHandler(h.deps);
    expect(await handler(new Request('http://api/league'))).toBeNull();
    expect(await handler(new Request('http://api/sync/events'))).toBeNull();
    expect((await h.call('ada', 'PUT', '/blueprints')).status).toBe(405);
    expect((await h.call('ada', 'GET', '/blueprints/x/y/z')).status).toBe(404);
    const bad = await handler(new Request('http://api/blueprints', { method: 'POST', headers: { authorization: `Bearer ${USERS.ada}` }, body: '{nope' }));
    expect(bad!.status).toBe(400);
    const res = await handler(new Request('http://x.supabase.co/functions/v1/blueprints', { headers: { authorization: `Bearer ${USERS.ada}` } }));
    expect(res!.status).toBe(200);
    expect((await h.call(null, 'GET', '/events/active')).status).toBe(401);
  });

  it('is mounted ahead of the legacy router', async () => {
    const { createApiRequestHandler, InMemoryIncidentRepository, InMemoryLeagueRepository, createCommunityHandler } = await import('../src');
    const h = await harness();
    const app = createApiRequestHandler({
      authenticate: h.deps.authenticate, now: h.deps.now, repo: h.events, league: new InMemoryLeagueRepository(), incidents: new InMemoryIncidentRepository(),
      community: createCommunityHandler(h.deps),
    });
    const auth = { authorization: `Bearer ${USERS.ada}` };
    expect((await app(new Request('http://api/blueprints', { headers: auth }))).status).toBe(200);
    expect((await app(new Request('http://api/league', { headers: auth }))).status).toBe(200);
    expect((await app(new Request('http://api/nothing', { headers: auth }))).status).toBe(404);
  });
});
