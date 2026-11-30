import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(__dirname, '../../../supabase');
const U1 = '00000000-0000-4000-8000-0000000000a1';
const U2 = '00000000-0000-4000-8000-0000000000a2';
const E1 = '11111111-1111-4111-8111-111111111111';

// Minimal stand-in for Supabase's auth schema and roles.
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

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const insertEvent = (id: string, user: string) =>
  db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', now())`, [id, user]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}')`);
});

describe('supabase migrations', () => {
  it('creates a profile when an auth user is created', async () => {
    const r = await db.query('select user_id from profiles order by user_id');
    expect(r.rows).toHaveLength(2);
  });

  it('seed file applies', async () => {
    await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'));
    const r = await db.query<{ display_name: string }>(`select display_name from profiles where display_name <> ''`);
    expect(r.rows[0]?.display_name).toBe('Demo Mayor');
  });

  it('a user can insert and read their own events', async () => {
    await as(U1, () => insertEvent(E1, U1));
    const rows = await as(U1, () => db.query('select id from progress_events'));
    expect(rows.rows).toHaveLength(1);
  });

  it('the primary key is (user_id, id)', async () => {
    const r = await db.query<{ col: string }>(
      `select a.attname as col from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
       where i.indrelid = 'public.progress_events'::regclass and i.indisprimary order by array_position(i.indkey::int2[], a.attnum)`,
    );
    expect(r.rows.map((x) => x.col)).toEqual(['user_id', 'id']);
  });

  it('for one user the id is unique so retries are no-ops with ON CONFLICT (user_id, id) DO NOTHING', async () => {
    await expect(as(U1, () => insertEvent(E1, U1))).rejects.toThrow(/duplicate key/);
    const r = await as(U1, () =>
      db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', now()) on conflict (user_id, id) do nothing returning id`, [E1, U1]),
    );
    expect(r.rows).toHaveLength(0);
  });

  it('two users may use the same event id; each sees only their own row', async () => {
    const r = await as(U2, () =>
      db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', now()) on conflict (user_id, id) do nothing returning id`, [E1, U2]),
    );
    expect(r.rows).toHaveLength(1);
    expect((await as(U2, () => db.query('select user_id from progress_events where id = $1', [E1]))).rows).toEqual([{ user_id: U2 }]);
    expect((await as(U1, () => db.query('select user_id from progress_events where id = $1', [E1]))).rows).toEqual([{ user_id: U1 }]);
    await db.query('delete from progress_events where user_id = $1 and id = $2', [U2, E1]); // keep later tests as they were
  });

  it("a user cannot insert for, or read, someone else's events", async () => {
    await expect(as(U2, () => insertEvent('22222222-2222-4222-8222-222222222222', U1))).rejects.toThrow(/row-level security/);
    const rows = await as(U2, () => db.query('select id from progress_events'));
    expect(rows.rows).toHaveLength(0);
  });

  it('events are append-only for users', async () => {
    await expect(as(U1, () => db.query(`update progress_events set type = 'X'`))).rejects.toThrow(/permission denied/);
    await expect(as(U1, () => db.query(`delete from progress_events`))).rejects.toThrow(/permission denied/);
    const rows = await db.query('select id from progress_events');
    expect(rows.rows).toHaveLength(1);
  });

  it('player_state: own read only, no client writes; service role writes', async () => {
    await db.exec(`reset role; insert into player_state (user_id, state) values ('${U1}', '{"xp":5}'), ('${U2}', '{"xp":9}')`);
    const mine = await as(U1, () => db.query<{ user_id: string }>('select user_id from player_state'));
    expect(mine.rows.map((r) => r.user_id)).toEqual([U1]);
    await expect(as(U1, () => db.query(`update player_state set state = '{}'`))).rejects.toThrow(/permission denied/);
    await expect(as(U1, () => db.query(`insert into player_state (user_id, state) values ('${U1}', '{}')`))).rejects.toThrow();
  });

  it('anon sees nothing', async () => {
    await expect(as(null, () => db.query('select * from progress_events'))).rejects.toThrow(/permission denied/);
  });

  it('profiles: own row only', async () => {
    const rows = await as(U1, () => db.query('select user_id from profiles'));
    expect(rows.rows).toHaveLength(1);
    const upd = await as(U1, () => db.query(`update profiles set display_name = 'x' where user_id = '${U2}'`));
    expect(upd.affectedRows).toBe(0);
  });
});

describe('keyset pagination index', () => {
  it('(user_id, client_at, id) keyset query returns stable order across equal timestamps', async () => {
    const ids = ['22222222-2222-4222-8222-000000000003', '22222222-2222-4222-8222-000000000001', '22222222-2222-4222-8222-000000000002'];
    for (const id of ids) {
      await db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', '2026-02-01T00:00:00Z')`, [id, U2]);
    }
    const q = `select id from progress_events where user_id = $1
      and (client_at > $2::timestamptz or (client_at = $2::timestamptz and id > $3::uuid))
      order by client_at, id limit 2`;
    const first = await db.query<{ id: string }>(q, [U2, '1970-01-01T00:00:00Z', '00000000-0000-0000-0000-000000000000']);
    expect(first.rows.map((r) => r.id)).toEqual([ids[1], ids[2]]);
    const next = await db.query<{ id: string }>(q, [U2, '2026-02-01T00:00:00Z', ids[2]]);
    expect(next.rows.map((r) => r.id)).toEqual([ids[0]]);
  });
});
