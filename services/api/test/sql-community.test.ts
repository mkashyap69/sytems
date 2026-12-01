import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { SupabaseDb, UniqueViolation, RuleViolation, createCommunityHandler, InMemoryRepository } from '../src';
import { graphSchema } from '../src';
import { NOW, USERS } from './community-helpers';
import { design } from './helpers';

const root = join(__dirname, '../../../supabase');
const A = USERS.ada;
const B = USERS.bo;
const C = USERS.cy;
const D = USERS.di;
const graph = design(2);

const STUB = `
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
`;

let db: PGlite;
async function as<T>(role: 'anon' | 'authenticated' | 'service_role', user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const svc = <T>(fn: () => Promise<T>) => as('service_role', null, fn);
const q = (sql: string, params: unknown[] = []) => db.query<any>(sql, params);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  for (const [i, u] of [A, B, C, D].entries()) {
    await db.exec(`insert into auth.users (id) values ('${u}')`);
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

  it('players read only their own blueprints and cannot write them', async () => {
    const rows = await as('authenticated', A, async () => (await q('select user_id from blueprints')).rows);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r: { user_id: string }) => r.user_id === A)).toBe(true);
    await as('authenticated', A, async () => {
      await expect(q(`update blueprints set title = 'x' where user_id = $1`, [A])).rejects.toThrow(/permission denied/);
      await expect(q(`insert into blueprints (user_id, title, origin, graph) values ($1,'x','sandbox','{}')`, [A])).rejects.toThrow(/permission denied/);
      await expect(q(`delete from blueprints`)).rejects.toThrow(/permission denied/);
    });
    await as('anon', null, async () => {
      await expect(q('select * from blueprints')).rejects.toThrow(/permission denied/);
    });
  });

  it('the public share function returns the design and author name only, not ids, and respects hidden and unshared', async () => {
    const r = await as('anon', null, async () => (await q('select * from get_shared_blueprint($1)', [TOKEN_A])).rows);
    expect(r).toHaveLength(1);
    expect(r[0].author_name).toBe('Ada');
    expect(Object.keys(r[0]).sort()).toEqual(['author_name', 'graph', 'level_id', 'origin', 'shared_at', 'sim_summary', 'title']);
    expect(JSON.stringify(r)).not.toContain(A);
    expect(await as('anon', null, async () => (await q(`select * from get_shared_blueprint('nope')`)).rows)).toHaveLength(0);
    expect(await as('anon', null, async () => (await q(`select * from get_shared_blueprint(null)`)).rows)).toHaveLength(0);
    await svc(() => q('update blueprints set hidden = true where id = $1', [ID(1)]));
    expect(await as('anon', null, async () => (await q('select * from get_shared_blueprint($1)', [TOKEN_A])).rows)).toHaveLength(0);
    await svc(() => q('update blueprints set hidden = false where id = $1', [ID(1)]));
  });
});

describe('events and billing tables', () => {
  it('events are readable by players, entries are private, and ends must follow starts', async () => {
    await svc(() => q(`insert into seasonal_events (id, name, starts_at, ends_at, rules) values ('bf', 'Black Friday', now(), now() + interval '1 day', '{}')`));
    await expect(svc(() => q(`insert into seasonal_events (id, name, starts_at, ends_at, rules) values ('bad', 'x', now(), now(), '{}')`))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into seasonal_events (id, name, starts_at, ends_at, rules) values ('Bad Id', 'x', now(), now() + interval '1 day', '{}')`))).rejects.toThrow(/check/);
    await svc(() => q(`insert into seasonal_event_entries (event_id, user_id, stars, cost_per_month, p99_ms) values ('bf', $1, 2, 10, 5), ('bf', $2, 3, 10, 5)`, [A, B]));
    await expect(svc(() => q(`insert into seasonal_event_entries (event_id, user_id) values ('bf', $1)`, [A]))).rejects.toThrow(/unique|duplicate/);
    await expect(svc(() => q(`insert into seasonal_event_entries (event_id, user_id, stars) values ('bf', $1, 4)`, [C]))).rejects.toThrow(/check/);
    expect(await as('authenticated', A, async () => (await q('select * from seasonal_events')).rows)).toHaveLength(1);
    const mine = await as('authenticated', A, async () => (await q('select user_id from seasonal_event_entries')).rows);
    expect(mine).toEqual([{ user_id: A }]);
    await as('authenticated', A, async () => {
      await expect(q(`update seasonal_event_entries set stars = 3`)).rejects.toThrow(/permission denied/);
    });
  });

  it('entitlements are read-only for players; billing events are invisible and unique', async () => {
    await svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'pro', 'stripe')`, [A]));
    await expect(svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'gold', 'stripe')`, [B]))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into entitlements (user_id, plan, source) values ($1, 'pro', 'paypal')`, [B]))).rejects.toThrow(/check/);
    await as('authenticated', B, async () => {
      expect((await q('select * from entitlements')).rows).toHaveLength(0);
      await expect(q(`insert into entitlements (user_id, plan) values ($1, 'pro')`, [B])).rejects.toThrow(/permission denied/);
      await expect(q('select * from billing_events')).rejects.toThrow(/permission denied/);
    });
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

  it('player can see their friendships but not the other player id (column grants), and cannot write', async () => {
    await as('authenticated', B, async () => {
      const rows = (await q('select id, status from friendships')).rows;
      expect(rows).toHaveLength(1);
      await expect(q('select requester_id from friendships')).rejects.toThrow(/permission denied/);
      await expect(q(`update friendships set status = 'accepted'`)).rejects.toThrow(/permission denied/);
    });
    await as('authenticated', C, async () => expect((await q('select id from friendships')).rows).toHaveLength(0));
  });

  it('blocks are private to the blocker', async () => {
    await svc(() => q(`insert into blocks (blocker_id, blocked_id) values ($1, $2)`, [A, B]));
    await expect(svc(() => q(`insert into blocks (blocker_id, blocked_id) values ($1, $2)`, [A, B]))).rejects.toThrow(/unique|duplicate/);
    expect(await as('authenticated', B, async () => (await q('select * from blocks')).rows)).toHaveLength(0);
    expect(await as('authenticated', A, async () => (await q('select * from blocks')).rows)).toHaveLength(1);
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

  it('members see their guild and fellows (without user ids), outsiders see nothing', async () => {
    await as('authenticated', A, async () => {
      expect((await q('select * from guilds')).rows).toHaveLength(1);
      expect((await q('select role from guild_members')).rows).toHaveLength(2);
      await expect(q('select user_id from guild_members')).rejects.toThrow(/permission denied/);
    });
    const outsider = [C, D].find(async () => true)!;
    await as('authenticated', outsider, async () => {
      expect((await q('select * from guilds')).rows).toHaveLength(0);
      expect((await q('select id from guild_members')).rows.length).toBe(0);
    });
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

  it('owners read reviews on their requests via their own request row; reviewers read their own', async () => {
    expect(await as('authenticated', B, async () => (await q('select id from design_reviews')).rows)).toEqual([{ id: RV }]);
    expect(await as('authenticated', D, async () => (await q('select id from design_reviews')).rows)).toEqual([]);
    expect(await as('authenticated', A, async () => (await q('select id from review_requests')).rows)).toEqual([{ id: R }]);
    await as('authenticated', B, async () => {
      await expect(q(`update design_reviews set body = 'edited review text'`)).rejects.toThrow(/permission denied/);
    });
  });

  it('reports are unique per reporter and target', async () => {
    const rep = (u: string) => svc(() => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1,'review',$2,'spam')`, [u, RV]));
    await rep(C);
    await expect(rep(C)).rejects.toThrow(/unique|duplicate/);
    await rep(D);
    await expect(svc(() => q(`insert into reports (reporter_id, target_type, target_id, reason) values ($1,'review',$2,'rude')`, [A, RV]))).rejects.toThrow(/check/);
  });

  it('deleting a user cascades their rows and anonymises their reviews and reports', async () => {
    await q('delete from auth.users where id = $1', [B]);
    const review = (await q('select reviewer_id, body from design_reviews where id = $1', [RV])).rows[0];
    expect(review).toMatchObject({ reviewer_id: null, body: 'a reasonable review text' });
    expect((await q('select * from blueprints where user_id = $1', [B])).rows).toHaveLength(0);
    expect((await q('select * from friendships')).rows).toHaveLength(0);
    expect((await q('select * from blocks')).rows).toHaveLength(0);
    expect((await q('select * from profiles where user_id = $1', [B])).rows).toHaveLength(0);
    await q('delete from auth.users where id = $1', [C]);
    expect((await q('select reporter_id from reports where target_id = $1 order by created_at', [RV])).rows.map((r: any) => r.reporter_id)).toContain(null);
    // deleting a blueprint takes its requests and their reviews with it
    await svc(() => q('delete from blueprints where id = $1', [ID(1)]));
    expect((await q('select * from review_requests')).rows).toHaveLength(0);
    expect((await q('select * from design_reviews')).rows).toHaveLength(0);
  });
});

describe('teams tables', () => {
  const O = ID(400);
  it('hashes only, roles, and admin-only visibility of members and invites', async () => {
    await svc(() => q(`insert into orgs (id, name, created_by) values ($1, 'Acme', $2)`, [O, A]));
    await expect(svc(() => q(`insert into orgs (name) values ('x')`))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into orgs (name, seats) values ('Acme2', -1)`))).rejects.toThrow(/check/);
    await svc(() => q(`insert into org_members (org_id, user_id, role) values ($1,$2,'admin'), ($1,$3,'member')`, [O, A, D]));
    await expect(svc(() => q(`insert into org_members (org_id, user_id) values ($1,$2)`, [O, A]))).rejects.toThrow(/unique|duplicate/);
    const h = 'a'.repeat(64);
    await svc(() => q(`insert into org_invites (org_id, email_hash, token_hash, expires_at) values ($1,$2,$3, now() + interval '7 days')`, [O, h, h]));
    await expect(svc(() => q(`insert into org_invites (org_id, email_hash, token_hash, expires_at) values ($1,'plain@example.com','b', now())`, [O]))).rejects.toThrow(/check/);
    await expect(svc(() => q(`insert into org_invites (org_id, email_hash, token_hash, expires_at) values ($1,$2,$2, now())`, [O, h]))).rejects.toThrow(/unique|duplicate/);

    expect(await as('authenticated', A, async () => (await q('select role from org_members')).rows)).toHaveLength(2);
    expect(await as('authenticated', D, async () => (await q('select role from org_members')).rows)).toEqual([{ role: 'member' }]);
    expect(await as('authenticated', D, async () => (await q('select id from org_invites')).rows)).toHaveLength(0);
    expect(await as('authenticated', A, async () => (await q('select id from org_invites')).rows)).toHaveLength(1);
    expect(await as('authenticated', D, async () => (await q('select name from orgs')).rows)).toEqual([{ name: 'Acme' }]);
    await as('authenticated', A, async () => {
      await expect(q('select user_id from org_members')).rejects.toThrow(/permission denied/);
      await expect(q(`update orgs set seats = 100`)).rejects.toThrow(/permission denied/);
    });
  });
});

describe('moderators table', () => {
  it('is readable only by the moderator themself and written only by the service role', async () => {
    await svc(() => q('insert into moderators (user_id) values ($1)', [D]));
    expect(await as('authenticated', D, async () => (await q('select * from moderators')).rows)).toHaveLength(1);
    expect(await as('authenticated', A, async () => (await q('select * from moderators')).rows)).toHaveLength(0);
    await as('authenticated', A, async () => {
      await expect(q('insert into moderators (user_id) values ($1)', [A])).rejects.toThrow(/permission denied/);
    });
  });
});

/** A supabase-js-shaped query builder over PGlite, to run the real SupabaseDb adapter and handlers against the real SQL. */
function shim() {
  const run = async (st: any) => {
    const cols = (o: Record<string, unknown>) => Object.keys(o);
    const params: unknown[] = [];
    const p = (v: unknown) => (params.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v), `$${params.length}`);
    const where = () =>
      st.filters.length
        ? ' where ' + st.filters.map((f: any) => (f.op === 'is' ? `${f.k} is null` : f.op === 'in' ? `${f.k} = any(${p('{' + f.v.join(',') + '}')}::${f.cast ?? 'text'}[])` : `${f.k} ${f.op === 'gte' ? '>=' : '='} ${p(f.v)}`)).join(' and ')
        : '';
    let sql: string;
    if (st.op === 'insert') sql = `insert into ${st.table} (${cols(st.payload).join(',')}) values (${cols(st.payload).map((c) => p(st.payload[c])).join(',')}) returning *`;
    else if (st.op === 'upsert') sql = `insert into ${st.table} (${cols(st.payload).join(',')}) values (${cols(st.payload).map((c) => p(st.payload[c])).join(',')}) on conflict (${st.onConflict}) do update set ${cols(st.payload).map((c) => `${c} = excluded.${c}`).join(',')} returning *`;
    else if (st.op === 'update') sql = `update ${st.table} set ${cols(st.payload).map((c) => `${c} = ${p(st.payload[c])}`).join(',')}${where()} returning *`;
    else if (st.op === 'delete') sql = `delete from ${st.table}${where()} returning *`;
    else sql = `select * from ${st.table}${where()}${st.order.length ? ' order by ' + st.order.map((o: any) => `${o.col} ${o.asc ? 'asc' : 'desc'} nulls last`).join(',') : ''}${st.limit !== undefined ? ` limit ${st.limit}` : ''}`;
    try {
      await db.exec(`set role service_role`);
      const r = await db.query<any>(sql, params);
      const rows = r.rows.map((row: any) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])));
      return { data: st.single ? rows[0] ?? null : rows, error: rows.length || !st.single ? null : { code: 'PGRST116', message: 'no rows' } };
    } catch (e: any) {
      return { data: null, error: { code: e.code, message: e.message } };
    } finally {
      await db.exec('reset role');
    }
  };
  return {
    from(table: string) {
      const st: any = { table, op: 'select', filters: [], order: [], single: false };
      const q: any = {
        select: () => q,
        insert: (row: any) => ((st.op = 'insert'), (st.payload = row), q),
        upsert: (row: any, o: { onConflict: string }) => ((st.op = 'upsert'), (st.payload = row), (st.onConflict = o.onConflict), q),
        update: (row: any) => ((st.op = 'update'), (st.payload = row), q),
        delete: () => ((st.op = 'delete'), q),
        eq: (k: string, v: unknown) => (st.filters.push({ op: 'eq', k, v }), q),
        is: (k: string) => (st.filters.push({ op: 'is', k }), q),
        in: (k: string, v: unknown[]) => (st.filters.push({ op: 'in', k, v, cast: /(^|_)id$/.test(k) ? 'uuid' : 'text' }), q),
        gte: (k: string, v: unknown) => (st.filters.push({ op: 'gte', k, v }), q),
        order: (col: string, o: { ascending: boolean }) => (st.order.push({ col, asc: o.ascending }), q),
        limit: (n: number) => ((st.limit = n), q),
        single: () => ((st.single = true), q),
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run(st).then(res, rej),
      };
      return q;
    },
  };
}

describe('SupabaseDb and the handlers against the real SQL', () => {
  it('maps unique and rule violations to typed errors and round-trips rows', async () => {
    const [X1, X2, X3] = [ID(951), ID(952), ID(953)];
    for (const x of [X1, X2, X3]) await q('insert into auth.users (id) values ($1)', [x]);
    const sdb = new SupabaseDb(shim());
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
    const sdb = new SupabaseDb(shim());
    const deleted: string[] = [];
    const handler = createCommunityHandler({
      db: sdb,
      events: new InMemoryRepository(),
      now: () => NOW,
      authenticate: async (a) => a?.replace('Bearer ', '') ?? null,
      deleteAuthUser: async (id) => {
        deleted.push(id);
        await q('delete from auth.users where id = $1', [id]);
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
