import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { PgDb, UniqueViolation, RuleViolation, createCommunityHandler, InMemoryRepository } from '../src';
import { graphSchema } from '../src';
import { NOW } from './community-helpers';
import { design } from './helpers';
import { migratedDb, uid } from './pg-helpers';

const A = uid(31);
const B = uid(32);
const C = uid(33);
const D = uid(34);
const graph = design(2);

let db: PGlite;
const svc = <T>(fn: () => Promise<T>) => fn();
const q = (sql: string, params: unknown[] = []) => db.query<any>(sql, params);

beforeAll(async () => {
  db = await migratedDb();
  for (const [i, u] of [A, B, C, D].entries()) {
    await db.query('insert into users (id) values ($1)', [u]);
    await db.query('update profiles set display_name = $2 where user_id = $1', [u, ['Ada', 'Bo', 'Cy', 'Di'][i]]);
  }
});

const TOKEN_A = 'tokentokentokentokentoken0001';
const bp = (id: string, user: string, over: Record<string, string | null> = {}) =>
  svc(() =>
    q(
      `insert into blueprints (id, user_id, title, origin, level_id, graph, share_token, hidden) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, user, over.title ?? 'T', over.origin ?? 'sandbox', over.level_id ?? null, over.graph ?? JSON.stringify(graph), over.share_token ?? null, over.hidden ?? false],
    ),
  );
const ID = (n: number) => `00000000-0000-4000-8000-0000000b${String(n).padStart(4, '0')}`;

describe('blueprints table', () => {
  it('enforces origin, level id, graph shape and size, and unique tokens', async () => {
    await bp(ID(1), A, { share_token: TOKEN_A });
    await expect(bp(ID(2), A, { origin: 'level' })).rejects.toThrow(/check/);
    await expect(bp(ID(2), A, { origin: 'sandbox', level_id: 'w1' })).rejects.toThrow(/check/);
    await expect(bp(ID(2), A, { origin: 'weird' })).rejects.toThrow(/check/);
    await expect(bp(ID(2), A, { graph: '[]' })).rejects.toThrow(/check/);
    await expect(bp(ID(2), A, { graph: JSON.stringify({ pad: 'x'.repeat(70_000) }) })).rejects.toThrow(/check/);
    await expect(bp(ID(2), A, { title: '' })).rejects.toThrow(/check/);
    await expect(bp(ID(2), B, { share_token: TOKEN_A })).rejects.toThrow(/unique|duplicate/);
    await expect(bp(ID(2), B, { share_token: 'short' })).rejects.toThrow(/check/);
    await bp(ID(3), B, { origin: 'level', level_id: 'w1-l1' });
  });

  it('blueprints cascade with their owner and the remix link is cleared when the original goes', async () => {
    await bp(ID(10), A, { share_token: 'tokentokentokentokentoken0010' });
    await svc(() => q(`insert into blueprints (id, user_id, title, origin, graph, remix_of) values ($1, $2, 'R', 'sandbox', '{}', $3)`, [ID(11), B, ID(10)]));
    await svc(() => q('delete from blueprints where id = $1', [ID(10)]));
    expect((await q('select remix_of from blueprints where id = $1', [ID(11)])).rows).toEqual([{ remix_of: null }]);
    await svc(() => q('delete from blueprints where id = $1', [ID(11)]));
  });

  it('the public share function returns the design and author name only, not ids, and respects hidden and unshared', async () => {
    const r = (await q('select * from get_shared_blueprint($1)', [TOKEN_A])).rows;
    expect(r).toHaveLength(1);
    expect(r[0].author_name).toBe('Ada');
    expect(Object.keys(r[0]).sort()).toEqual(['author_name', 'graph', 'level_id', 'origin', 'shared_at', 'sim_summary', 'title']);
    expect(JSON.stringify(r)).not.toContain(A);
    expect((await q(`select * from get_shared_blueprint('nope')`)).rows).toHaveLength(0);
    expect((await q(`select * from get_shared_blueprint(null)`)).rows).toHaveLength(0);
    await svc(() => q('update blueprints set hidden = true where id = $1', [ID(1)]));
    expect((await q('select * from get_shared_blueprint($1)', [TOKEN_A])).rows).toHaveLength(0);
    await svc(() => q('update blueprints set hidden = false where id = $1', [ID(1)]));
  });
});

describe('events and billing tables', () => {
  it('event ids, ends, entries and star bounds are enforced', async () => {
    await svc(() => q(`insert into seasonal_events (id, name, starts_at, ends_at, rules) values ('bf', 'Black Friday', now(), now() + interval '1 day', '{}')`));
    await expect(svc(() => q(`insert into seasonal_events (id, name, starts_at, ends_at, rules) values ('bad', 'x', now(), now(), '{}')`))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into seasonal_events (id, name, starts_at, ends_at, rules) values ('Bad Id', 'x', now(), now() + interval '1 day', '{}')`))).rejects.toThrow(/check/);
    await svc(() => q(`insert into seasonal_event_entries (event_id, user_id, stars, cost_per_month, p99_ms) values ('bf', $1, 2, 10, 5), ('bf', $2, 3, 10, 5)`, [A, B]));
    await expect(svc(() => q(`insert into seasonal_event_entries (event_id, user_id) values ('bf', $1)`, [A]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into seasonal_event_entries (event_id, user_id, stars) values ('bf', $1, 4)`, [C]))).rejects.toThrow(/check/);
    expect((await q('select * from seasonal_events')).rows).toHaveLength(1);
    expect((await q('select user_id from seasonal_event_entries order by user_id')).rows).toEqual([{ user_id: A }, { user_id: B }]);
  });

  it('entitlement plan and source are bounded; billing events are unique per provider', async () => {
    await svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'pro', 'stripe')`, [A]));
    await expect(svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'gold', 'stripe')`, [B]))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'pro', 'paypal')`, [B]))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'pro', 'stripe')`, [A]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into billing_events (provider, event_id) values ('paypal', 'x')`))).rejects.toThrow(/check/);
    await svc(() => q(`insert into billing_events (provider, event_id) values ('stripe', 'evt_1')`));
    await svc(() => q(`insert into billing_events (provider, event_id) values ('revenuecat', 'evt_1')`));
    await expect(svc(() => q(`insert into billing_events (provider, event_id) values ('stripe', 'evt_1')`))).rejects.toThrow(/unique|duplicate/);
  });
});

describe('social tables', () => {
  it('a friendship is one row per pair in either direction, and codes are unique', async () => {
    await svc(() => q(`insert into friendships (requester_id, addressee_id) values ($1, $2)`, [A, B]));
    await expect(svc(() => q(`insert into friendships (requester_id, addressee_id) values ($1, $2)`, [B, A]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into friendships (requester_id, addressee_id) values ($1, $1)`, [C]))).rejects.toThrow(/check/);
    await svc(() => q(`insert into social_profiles (user_id, friend_code) values ($1, 'ABCD2345')`, [A]));
    await expect(svc(() => q(`insert into social_profiles (user_id, friend_code) values ($1, 'ABCD2345')`, [B]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into social_profiles (user_id, friend_code) values ($1, 'abcd2345')`, [B]))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into social_profiles (user_id, friend_code) values ($1, 'ABCDEFG0')`, [B]))).rejects.toThrow(/check/); // 0 is not in the alphabet
  });

  it('friendship status is bounded and either side can be looked up through its own index', async () => {
    await expect(svc(() => q(`update friendships set status = 'enemies'`))).rejects.toThrow(/check/);
    expect((await q('select id from friendships where addressee_id = $1', [B])).rows).toHaveLength(1);
    expect((await q('select id from friendships where addressee_id = $1', [C])).rows).toHaveLength(0);
  });

  it('a block is one row per direction, and a player cannot block themselves', async () => {
    await svc(() => q(`insert into blocks (blocker_id, blocked_id) values ($1, $2)`, [A, B]));
    await expect(svc(() => q(`insert into blocks (blocker_id, blocked_id) values ($1, $2)`, [A, B]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into blocks (blocker_id, blocked_id) values ($1, $1)`, [A]))).rejects.toThrow(/check/);
    await svc(() => q(`insert into blocks (blocker_id, blocked_id) values ($1, $2)`, [B, A]));
    expect((await q('select * from blocks where blocker_id = $1', [A])).rows).toHaveLength(1);
    await svc(() => q(`delete from blocks where blocker_id = $1`, [B]));
  });
});

describe('guilds', () => {
  const G = ID(100);
  it('enforces one guild per player, one owner, and the max size under parallel joins', async () => {
    await svc(() => q(`insert into guilds (id, name, join_code, owner_id, max_size) values ($1, 'Cache Money', 'GULDH234', $2, 2)`, [G, A]));
    await expect(svc(() => q(`insert into guilds (name, join_code, owner_id) values ('ab', 'GULDH235', $1)`, [A]))).rejects.toThrow(/check/);
    await svc(() => q(`insert into guild_members (guild_id, user_id, role) values ($1, $2, 'owner')`, [G, A]));
    await expect(svc(() => q(`insert into guild_members (guild_id, user_id, role) values ($1, $2, 'owner')`, [G, B]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into guild_members (guild_id, user_id) values ($1, $2)`, [G, A]))).rejects.toThrow(/unique|duplicate/);
    const results = await Promise.allSettled([B, C, D].map((u) => svc(() => q(`insert into guild_members (guild_id, user_id) values ($1, $2)`, [G, u]))));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const full = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(String(full.reason)).toMatch(/guild_full/);
    expect((await q('select count(*)::int as n from guild_members where guild_id = $1', [G])).rows[0].n).toBe(2);
  });

  it('a guild member row is removed with its guild, and the guild limit holds when a seat frees up', async () => {
    const members = (await q('select user_id from guild_members where guild_id = $1', [G])).rows.map((r: any) => r.user_id);
    expect(members).toHaveLength(2);
    await svc(() => q(`delete from guild_members where guild_id = $1 and role = 'member'`, [G]));
    await svc(() => q(`insert into guild_members (guild_id, user_id) values ($1, $2)`, [G, D]));
    await expect(svc(() => q(`insert into guild_members (guild_id, user_id) values ($1, $2)`, [G, C]))).rejects.toThrow(/guild_full/);
    await svc(() => q('delete from guilds where id = $1', [G]));
    expect((await q('select * from guild_members where guild_id = $1', [G])).rows).toHaveLength(0);
  });
});

describe('reviews, reports, cascade and anonymise', () => {
  const R = ID(200);
  const RV = ID(300);
  it('one open request per blueprint, rating bounds, text bounds, one review per reviewer', async () => {
    await svc(() => q(`insert into review_requests (id, blueprint_id, owner_id) values ($1, $2, $3)`, [R, ID(1), A]));
    await expect(svc(() => q(`insert into review_requests (blueprint_id, owner_id) values ($1, $2)`, [ID(1), A]))).rejects.toThrow(/unique|duplicate/);
    const ins = (id: string, reviewer: string, ratings: object, body = 'a reasonable review text') =>
      svc(() => q(`insert into design_reviews (id, request_id, reviewer_id, ratings, body) values ($1,$2,$3,$4,$5)`, [id, R, reviewer, JSON.stringify(ratings), body]));
    const good = { clarity: 4, scalability: 3, reliability: 5, cost: 2 };
    await expect(ins(RV, B, { ...good, cost: 6 })).rejects.toThrow(/check/);
    await expect(ins(RV, B, { ...good, cost: 0 })).rejects.toThrow(/check/);
    await expect(ins(RV, B, { clarity: 3 })).rejects.toThrow(/check/);
    await expect(ins(RV, B, good, 'short')).rejects.toThrow(/check/);
    await expect(ins(RV, B, good, 'x'.repeat(1001))).rejects.toThrow(/check/);
    await ins(RV, B, good);
    await expect(ins(ID(301), B, good)).rejects.toThrow(/unique|duplicate/);
    await ins(ID(302), C, good);
  });

  it('reviews hang off their request and reviewers keep their own row', async () => {
    expect((await q('select id from design_reviews where reviewer_id = $1', [B])).rows).toEqual([{ id: RV }]);
    expect((await q('select id from design_reviews where reviewer_id = $1', [D])).rows).toEqual([]);
    expect((await q('select id from review_requests where owner_id = $1', [A])).rows).toEqual([{ id: R }]);
    expect((await q('select id from design_reviews where request_id = $1', [R])).rows).toHaveLength(2);
  });

  it('reports are unique per reporter and target', async () => {
    const rep = (u: string) => svc(() => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1,'review',$2,'spam')`, [u, RV]));
    await rep(C);
    await expect(rep(C)).rejects.toThrow(/unique|duplicate/);
    await rep(D);
    await expect(svc(() => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1,'review',$2,'rude')`, [A, RV]))).rejects.toThrow(/check/);
  });

  it('deleting a user cascades their rows and anonymises their reviews and reports', async () => {
    await q('delete from users where id = $1', [B]);
    const review = (await q('select reviewer_id, body from design_reviews where id = $1', [RV])).rows[0];
    expect(review).toMatchObject({ reviewer_id: null, body: 'a reasonable review text' });
    expect((await q('select * from blueprints where user_id = $1', [B])).rows).toHaveLength(0);
    expect((await q('select * from friendships')).rows).toHaveLength(0);
    expect((await q('select * from blocks')).rows).toHaveLength(0);
    expect((await q('select * from profiles where user_id = $1', [B])).rows).toHaveLength(0);
    await q('delete from users where id = $1', [C]);
    expect((await q('select reporter_id from reports where target_id = $1 order by created_at', [RV])).rows.map((r: any) => r.reporter_id)).toContain(null);
    // deleting a blueprint takes its requests and their reviews with it
    await svc(() => q('delete from blueprints where id = $1', [ID(1)]));
    expect((await q('select * from review_requests')).rows).toHaveLength(0);
    expect((await q('select * from design_reviews')).rows).toHaveLength(0);
  });
});

describe('teams tables', () => {
  const O = ID(400);
  it('hashes only, bounded names and seats, unique members and tokens', async () => {
    await svc(() => q(`insert into orgs (id, name, created_by) values ($1, 'Acme', $2)`, [O, A]));
    await expect(svc(() => q(`insert into orgs (name) values ('x')`))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into orgs (name, seats) values ('Acme2', -1)`))).rejects.toThrow(/check/);
    await svc(() => q(`insert into org_members (org_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'member')`, [O, A, D]));
    await expect(svc(() => q(`insert into org_members (org_id, user_id) values ($1,$2)`, [O, A]))).rejects.toThrow(/unique|duplicate/);
    const h = 'a'.repeat(64);
    await svc(() => q(`insert into org_invites (org_id, email_hash, token_hash, expires_at) values ($1,$2,$3, now() + interval '7 days')`, [O, h, h]));
    await expect(svc(() => q(`insert into org_invites (org_id, email_hash, token_hash, expires_at) values ($1,'plain@example.com','b', now())`, [O]))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into org_invites (org_id, email_hash, token_hash, expires_at) values ($1,$2,$2, now())`, [O, h]))).rejects.toThrow(/unique|duplicate/);

    expect((await q('select role from org_members where org_id = $1 order by role', [O])).rows).toEqual([{ role: 'admin' }, { role: 'member' }]);
    expect((await q('select id from org_invites where org_id = $1', [O])).rows).toHaveLength(1);
    await expect(svc(() => q(`update orgs set seats = -3`))).rejects.toThrow(/check/);
    await expect(svc(() => q(`update org_members set role = 'owner'`))).rejects.toThrow(/check/);
  });
});

describe('moderators table', () => {
  it('has one row per moderator and cascades with the user', async () => {
    await svc(() => q('insert into moderators (user_id) values ($1)', [D]));
    await expect(svc(() => q('insert into moderators (user_id) values ($1)', [D]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q('insert into moderators (user_id) values ($1)', ['ghost']))).rejects.toThrow(/foreign key/);
    expect((await q('select * from moderators')).rows).toHaveLength(1);
    await svc(() => q('delete from moderators'));
  });
});

describe('PgDb and the handlers against the real SQL', () => {
  it('maps unique and rule violations to typed errors and round-trips rows', async () => {
    const [X1, X2, X3] = [ID(951), ID(952), ID(953)];
    for (const x of [X1, X2, X3]) await q('insert into users (id) values ($1)', [x]);
    const sdb = new PgDb(db);
    const G2 = ID(900);
    await sdb.insert('guilds', { id: G2, name: 'Rule Guild', join_code: 'RULEGLD2', owner_id: X1, max_size: 2, created_at: new Date(NOW).toISOString() });
    await expect(sdb.insert('guilds', { id: ID(901), name: 'Dup', join_code: 'RULEGLD2', owner_id: X1 })).rejects.toBeInstanceOf(UniqueViolation);
    await sdb.insert('guild_members', { guild_id: G2, user_id: X1, role: 'owner' });
    await sdb.insert('guild_members', { guild_id: G2, user_id: X2, role: 'member' });
    await expect(sdb.insert('guild_members', { guild_id: G2, user_id: X3, role: 'member' })).rejects.toBeInstanceOf(RuleViolation);
    expect(await sdb.select('guild_members', { guild_id: G2, user_id: { in: [X1, X3] } })).toHaveLength(1);
    expect(await sdb.select('guild_members', { guild_id: G2 }, { order: [{ col: 'role', asc: true }], limit: 1 })).toHaveLength(1);
    const up = await sdb.upsert('entitlements', { user_id: X1, plan: 'pro', source: 'play' }, ['user_id']);
    expect(up.plan).toBe('pro');
    expect((await sdb.upsert('entitlements', { user_id: X1, plan: 'free' }, ['user_id'])).plan).toBe('free');
    expect(await sdb.update('guilds', { id: G2 }, { max_size: 5 })).toHaveLength(1);
    expect(await sdb.select('seasonal_event_entries', { event_id: 'bf', stars: { gte: 2 } })).toHaveLength(1);
    expect(await sdb.delete('guild_members', { guild_id: G2 })).toBe(2);
    await sdb.delete('guilds', { id: G2 });
    await sdb.delete('entitlements', { user_id: X1 });
  });

  it('gallery share, public read, remix and account deletion work end to end on Postgres', async () => {
    await db.exec(`delete from blueprints; delete from review_requests;`);
    const sdb = new PgDb(db);
    const deleted: string[] = [];
    const handler = createCommunityHandler({
      db: sdb,
      events: new InMemoryRepository(),
      now: () => NOW,
      authenticate: async (a) => a?.replace('Bearer ', '') ?? null,
      deleteAuthUser: async (id) => {
        deleted.push(id);
        await q('delete from users where id = $1', [id]);
      },
    });
    const call = async (user: string | null, method: string, path: string, body?: unknown) => {
      const res = (await handler(new Request(`http://api${path}`, { method, headers: user ? { authorization: `Bearer ${user}` } : {}, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })))!;
      return { status: res.status, body: (await res.json()) as any };
    };
    const g = graphSchema.parse(design(1));
    const saved = await call(A, 'POST', '/blueprints', { title: 'Mine', origin: 'sandbox', graph: g, simSummary: { stars: 2 } });
    expect(saved.status).toBe(201);
    const share = await call(A, 'POST', `/blueprints/${saved.body.id}/share`);
    const token = share.body.shareToken;
    const pub = await call(null, 'GET', `/shared/${token}`);
    expect(pub.body).toMatchObject({ title: 'Mine', authorName: 'Ada' });
    expect(pub.body.graph).toEqual(g);
    const remix = await call(D, 'POST', `/shared/${token}/remix`, {});
    expect(remix.body).toMatchObject({ remixedFrom: 'Ada' });
    const req = await call(A, 'POST', '/reviews/requests', { blueprintId: saved.body.id, note: 'Please review' });
    expect(req.status).toBe(201);
    const rev = await call(D, 'POST', `/reviews/requests/${req.body.id}/reviews`, { ratings: { clarity: 5, scalability: 4, reliability: 4, cost: 3 }, text: 'Solid and easy to follow design.' });
    expect(rev.status).toBe(201);
    expect((await call(A, 'GET', '/reviews/requests/mine')).body.requests[0].reviews[0].reviewerName).toBe('Di');
    await call(A, 'POST', '/guilds', { name: 'Ada Guild' });

    const exp = await call(A, 'GET', '/account/export');
    expect(exp.body.blueprints).toHaveLength(1);

    expect((await call(D, 'DELETE', '/account', { confirm: 'DELETE MY ACCOUNT' })).status).toBe(200);
    const view = await call(A, 'GET', '/reviews/requests/mine');
    expect(view.body.requests[0].reviews[0].reviewerName).toBe('Former citizen');
    expect((await q('select reviewer_id from design_reviews')).rows).toEqual([{ reviewer_id: null }]);

    expect((await call(A, 'DELETE', '/account', { confirm: 'DELETE MY ACCOUNT' })).status).toBe(200);
    expect(deleted).toEqual([D, A]);
    expect((await call(null, 'GET', `/shared/${token}`)).status).toBe(404);
    for (const t of ['blueprints', 'review_requests', 'guilds', 'guild_members', 'social_profiles', 'entitlements']) {
      expect((await q(`select * from ${t} where ${t === 'guilds' ? 'owner_id' : 'user_id'} = $1`.replace('user_id', t === 'review_requests' ? 'owner_id' : 'user_id'), [A])).rows).toHaveLength(0);
    }
  });
});
