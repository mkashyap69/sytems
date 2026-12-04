import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import type { GameEvent } from '@stackopolis/game-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { PgEventRepository } from '../src';
import { MIGRATIONS_DIR, addUsers, migratedDb, uid } from './pg-helpers';

const U1 = uid(1);
const U2 = uid(2);
const E1 = '11111111-1111-4111-8111-111111111111';

let db: PGlite;
const insertEvent = (id: string, user: string) =>
  db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', now())`, [id, user]);

beforeAll(async () => {
  db = await migratedDb();
  await addUsers(db, [U1, U2]);
});

describe('migrations', () => {
  it('are plain Postgres: no auth schema, no policies, no row-level security, no extra roles', async () => {
    expect((await db.query(`select 1 from pg_namespace where nspname = 'auth'`)).rows).toHaveLength(0);
    expect((await db.query(`select 1 from pg_policies`)).rows).toHaveLength(0);
    expect((await db.query(`select relname from pg_class where relrowsecurity`)).rows).toHaveLength(0);
    for (const f of readdirSync(MIGRATIONS_DIR)) {
      const sql = readFileSync(join(MIGRATIONS_DIR, f), 'utf8');
      expect(sql, f).not.toMatch(/auth\.(users|uid)|row level security|create policy|to authenticated|service_role|\banon\b/i);
    }
  });

  it('migration files are numbered in order', () => {
    const names = readdirSync(MIGRATIONS_DIR).filter((n) => n.endsWith('.sql'));
    expect(names.sort()).toEqual(names.map((_, i) => names.find((n) => n.startsWith(String(i + 1).padStart(4, '0')))!));
  });

  it('every user id column is text (Firebase uids), never uuid', async () => {
    const r = await db.query<{ table_name: string; column_name: string; data_type: string }>(
      `select table_name, column_name, data_type from information_schema.columns
       where table_schema = 'public' and (column_name like '%user_id' or column_name in ('requester_id','addressee_id','blocker_id','blocked_id','owner_id','reviewer_id','reporter_id','created_by') or (table_name = 'users' and column_name = 'id'))`,
    );
    expect(r.rows.length).toBeGreaterThan(20);
    expect(r.rows.filter((x) => x.data_type !== 'text')).toEqual([]);
  });

  it('creates a profile when a user row is created, and Firebase-length uids are accepted', async () => {
    const r = await db.query('select user_id from profiles order by user_id');
    expect(r.rows).toEqual([{ user_id: U1 }, { user_id: U2 }]);
    expect(U1.length).toBeGreaterThan(20);
    await expect(db.query(`insert into users (id) values ('')`)).rejects.toThrow(/check/);
  });
});

describe('progress_events', () => {
  it('the primary key is (user_id, id)', async () => {
    const r = await db.query<{ col: string }>(
      `select a.attname as col from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
       where i.indrelid = 'public.progress_events'::regclass and i.indisprimary order by array_position(i.indkey::int2[], a.attnum)`,
    );
    expect(r.rows.map((x) => x.col)).toEqual(['user_id', 'id']);
  });

  it('for one user the id is unique so retries are no-ops with ON CONFLICT (user_id, id) DO NOTHING', async () => {
    await insertEvent(E1, U1);
    await expect(insertEvent(E1, U1)).rejects.toThrow(/duplicate key/);
    const r = await db.query(
      `insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', now()) on conflict (user_id, id) do nothing returning id`,
      [E1, U1],
    );
    expect(r.rows).toHaveLength(0);
  });

  it('two users may use the same event id; each has only their own row', async () => {
    const r = await db.query(
      `insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', now()) on conflict (user_id, id) do nothing returning id`,
      [E1, U2],
    );
    expect(r.rows).toHaveLength(1);
    expect((await db.query('select user_id from progress_events where id = $1 and user_id = $2', [E1, U2])).rows).toEqual([{ user_id: U2 }]);
    expect((await db.query('select user_id from progress_events where id = $1 and user_id = $2', [E1, U1])).rows).toEqual([{ user_id: U1 }]);
    await db.query('delete from progress_events where user_id = $1 and id = $2', [U2, E1]); // keep later tests as they were
  });

  it('an event for an unknown user is refused by the foreign key', async () => {
    await expect(insertEvent('22222222-2222-4222-8222-222222222222', 'nobody')).rejects.toThrow(/foreign key/);
    expect((await db.query('select id from progress_events')).rows).toHaveLength(1);
  });

  it('type length is bounded', async () => {
    await expect(db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, '', now())`, [E1.replace('1', '3'), U1])).rejects.toThrow(/check/);
  });
});

describe('player_state and profiles', () => {
  it('player_state version is at least 1 and there is one row per user', async () => {
    await db.query(`insert into player_state (user_id, state) values ($1, '{"xp":5}'), ($2, '{"xp":9}')`, [U1, U2]);
    await expect(db.query(`insert into player_state (user_id, state) values ($1, '{}')`, [U1])).rejects.toThrow(/duplicate key/);
    await expect(db.query(`update player_state set version = 0`)).rejects.toThrow(/check/);
  });

  it('profile display name is bounded', async () => {
    await expect(db.query(`update profiles set display_name = $1 where user_id = $2`, ['x'.repeat(61), U1])).rejects.toThrow(/check/);
    const upd = await db.query(`update profiles set display_name = 'x' where user_id = $1`, [U2]);
    expect(upd.affectedRows).toBe(1);
  });
});

describe('PgEventRepository against the real SQL', () => {
  const ev = (n: number, at: number): GameEvent =>
    ({ id: `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`, type: 'SessionFinished', at, minutes: 12 }) as unknown as GameEvent;
  const T = Date.UTC(2026, 1, 1);

  it('inserts, ignores duplicates per user, and returns only the inserted ids', async () => {
    const repo = new PgEventRepository(db);
    const a = ev(1, T);
    const b = ev(2, T);
    expect(await repo.insertEvents(U1, [a, b], T)).toEqual([a.id, b.id]);
    expect(await repo.insertEvents(U1, [a, ev(3, T + 1)], T)).toEqual([ev(3, 0).id]);
    expect(await repo.insertEvents(U2, [a], T)).toEqual([a.id]); // same id, another player
    expect(await repo.insertEvents(U1, [], T)).toEqual([]);
  });

  it('round-trips events (payload fields, id, type, epoch ms) and lists them in (at, id) order', async () => {
    const repo = new PgEventRepository(db);
    const list = await repo.listEvents(U1);
    const sf = list.filter((e) => e.type === 'SessionFinished');
    expect(sf.map((e) => e.id)).toEqual([ev(1, 0).id, ev(2, 0).id, ev(3, 0).id]);
    expect(sf[0]).toEqual(ev(1, T));
    expect(sf[2]).toEqual(ev(3, T + 1));
  });

  it('batches of more than one chunk insert completely', async () => {
    const repo = new PgEventRepository(db);
    const many = Array.from({ length: 1203 }, (_, i) => ev(1000 + i, T + 5000 + i));
    expect(await repo.insertEvents(U2, many, T)).toHaveLength(1203);
    expect((await repo.listEvents(U2)).length).toBe(1204);
  });

  it('keyset pagination is stable across equal timestamps and ends with an empty page', async () => {
    const repo = new PgEventRepository(db);
    const same = Date.UTC(2026, 2, 1);
    const P = uid(4);
    await addUsers(db, [P]);
    const ids = [3, 1, 2].map((n) => ev(5000 + n, same));
    await repo.insertEvents(P, ids, same);
    const first = await repo.listEventsPage(P, { at: same - 1, id: '00000000-0000-0000-0000-000000000000' }, 2);
    expect(first.map((e) => e.id)).toEqual([ev(5001, 0).id, ev(5002, 0).id]);
    const next = await repo.listEventsPage(P, { at: same, id: ev(5002, 0).id }, 2);
    expect(next.map((e) => e.id)).toEqual([ev(5003, 0).id]);
    expect(await repo.listEventsPage(P, { at: same, id: ev(5003, 0).id }, 2)).toEqual([]);
    expect((await repo.listEventsPage(P, null, 2)).length).toBe(2);
  });

  it('the raw (user_id, client_at, id) keyset query returns stable order across equal timestamps', async () => {
    const ids = ['44444444-4444-4444-8444-000000000003', '44444444-4444-4444-8444-000000000001', '44444444-4444-4444-8444-000000000002'];
    for (const id of ids) {
      await db.query(`insert into progress_events (id, user_id, type, client_at) values ($1, $2, 'SessionStarted', '2026-02-01T00:00:00Z')`, [id, U2]);
    }
    const q = `select id from progress_events where user_id = $1 and type = 'SessionStarted'
      and (client_at > $2::timestamptz or (client_at = $2::timestamptz and id > $3::uuid))
      order by client_at, id limit 2`;
    const first = await db.query<{ id: string }>(q, [U2, '1970-01-01T00:00:00Z', '00000000-0000-0000-0000-000000000000']);
    expect(first.rows.map((r) => r.id)).toEqual([ids[1], ids[2]]);
    const next = await db.query<{ id: string }>(q, [U2, '2026-02-01T00:00:00Z', ids[2]]);
    expect(next.rows.map((r) => r.id)).toEqual([ids[0]]);
  });

  it('saveState upserts and bumps the version each time', async () => {
    const repo = new PgEventRepository(db);
    const state = { xp: 1 } as never;
    await addUsers(db, [uid(3)]);
    await repo.saveState(uid(3), state, T);
    await repo.saveState(uid(3), { xp: 2 } as never, T + 1000);
    const r = await db.query<{ version: string | number; state: unknown; updated_at: Date }>('select version, state, updated_at from player_state where user_id = $1', [uid(3)]);
    expect(Number(r.rows[0]!.version)).toBe(2);
    expect(r.rows[0]!.state).toEqual({ xp: 2 });
    expect(r.rows[0]!.updated_at.getTime()).toBe(T + 1000);
  });

  it('deleting the user removes their events, state and profile', async () => {
    await db.query('delete from users where id = $1', [U1]);
    for (const t of ['progress_events', 'player_state', 'profiles']) {
      expect((await db.query(`select 1 from ${t} where user_id = $1`, [U1])).rows, t).toHaveLength(0);
    }
    expect((await db.query('select 1 from progress_events where user_id = $1', [U2])).rows.length).toBeGreaterThan(0);
  });
});
