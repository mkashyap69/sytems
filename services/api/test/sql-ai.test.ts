import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { SupabaseEntitlementProvider, SupabaseInterviewSessionRepository, SupabaseQuotaRepository } from '../src';
import type { SupabaseRpcLike } from '../src';
import { newInterviewState } from '@stackopolis/ai';

const root = join(__dirname, '../../../supabase');
const U1 = '00000000-0000-4000-8000-0000000000b1';
const U2 = '00000000-0000-4000-8000-0000000000b2';
const D = '2026-06-01';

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
async function as<T>(role: 'authenticated' | 'service_role', user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const consume = (u: string, route: string, limit: number, day = D) =>
  as('service_role', null, async () => (await db.query<{ allowed: boolean; used: number }>('select * from ai_consume($1,$2,$3,$4)', [u, route, day, limit])).rows[0]!);
const usage = async (u: string, route: string, day = D) =>
  (await db.query<Record<string, unknown>>('select count, input_tokens, output_tokens, cache_read_tokens from ai_usage where user_id=$1 and route=$2 and day=$3', [u, route, day])).rows[0];

/** supabase-js-like shim so the real adapters run against PGlite. */
const shim: SupabaseRpcLike = {
  async rpc(fn, args) {
    const keys = Object.keys(args);
    try {
      const r = await db.query(`select * from ${fn}(${keys.map((_, i) => `$${i + 1}`).join(',')})`, keys.map((k) => args[k]));
      return { data: r.rows, error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  },
  from: () => { throw new Error('not used'); },
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}')`);
});

describe('ai_consume', () => {
  it('counts up to the limit and then refuses, without exceeding it', async () => {
    const seen = [];
    for (let i = 0; i < 5; i++) seen.push(await consume(U1, 'teach_pip', 3));
    expect(seen).toEqual([
      { allowed: true, used: 1 }, { allowed: true, used: 2 }, { allowed: true, used: 3 },
      { allowed: false, used: 3 }, { allowed: false, used: 3 },
    ]);
    expect((await usage(U1, 'teach_pip'))!.count).toBe(3);
  });

  it('parallel reservations never pass the limit', async () => {
    const rs = await Promise.all(Array.from({ length: 12 }, () => consume(U2, 'hint', 5)));
    expect(rs.filter((r) => r.allowed)).toHaveLength(5);
    expect((await usage(U2, 'hint'))!.count).toBe(5);
  });

  it('limit 0 blocks without creating usage, days and routes are independent', async () => {
    expect(await consume(U1, 'interview_start', 0)).toEqual({ allowed: false, used: 0 });
    expect(await usage(U1, 'interview_start')).toBeUndefined();
    expect((await consume(U1, 'teach_pip', 3, '2026-06-02')).allowed).toBe(true);
    expect((await consume(U1, 'hint', 3)).allowed).toBe(true);
  });

  it('rejects unknown routes', async () => {
    await expect(consume(U1, 'free_for_all', 5)).rejects.toThrow(/check/);
  });
});

describe('ai_refund and ai_record_tokens', () => {
  it('refund gives one back and never goes below zero', async () => {
    await consume(U1, 'interview_turn', 5);
    await as('service_role', null, () => db.query('select ai_refund($1,$2,$3)', [U1, 'interview_turn', D]));
    await as('service_role', null, () => db.query('select ai_refund($1,$2,$3)', [U1, 'interview_turn', D]));
    expect((await usage(U1, 'interview_turn'))!.count).toBe(0);
  });

  it('adds tokens atomically and accumulates', async () => {
    await consume(U1, 'interview_finish', 5);
    for (const [i, o, c] of [[100, 20, 50], [10, 5, 0]] as const)
      await as('service_role', null, () => db.query('select ai_record_tokens($1,$2,$3,$4,$5,$6)', [U1, 'interview_finish', D, i, o, c]));
    expect(await usage(U1, 'interview_finish')).toEqual({ count: 1, input_tokens: 110, output_tokens: 25, cache_read_tokens: 50 });
  });
});

describe('row-level security', () => {
  it('players read only their own usage, entitlements and sessions, and cannot write them', async () => {
    const own = await as('authenticated', U1, async () => (await db.query<{ user_id: string }>('select user_id from ai_usage')).rows);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((r) => r.user_id === U1)).toBe(true);
    await as('authenticated', U1, async () => {
      await expect(db.query(`update ai_usage set count = 0 where user_id = $1`, [U1])).rejects.toThrow(/permission denied/);
      await expect(db.query(`insert into ai_usage (user_id, route, day, count) values ($1, 'hint', '2026-07-01', 0)`, [U1])).rejects.toThrow(/permission denied/);
      await expect(db.query(`insert into ai_entitlements (user_id, tier) values ($1, 'pro')`, [U1])).rejects.toThrow(/permission denied/);
    });
  });

  it('players cannot call the quota functions to reset or inflate their own counts', async () => {
    await as('authenticated', U1, async () => {
      await expect(db.query('select * from ai_consume($1,$2,$3,$4)', [U1, 'hint', D, 1000])).rejects.toThrow(/permission denied/);
      await expect(db.query('select ai_refund($1,$2,$3)', [U1, 'hint', D])).rejects.toThrow(/permission denied/);
    });
  });
});

describe('adapters against the real SQL', () => {
  it('SupabaseQuotaRepository consumes, records and refunds', async () => {
    const repo = new SupabaseQuotaRepository(shim);
    expect(await repo.consume(U2, 'teach_pip', D, 2)).toEqual({ allowed: true, used: 1 });
    await repo.recordTokens(U2, 'teach_pip', D, { inputTokens: 7, outputTokens: 3, cacheReadTokens: 1, cacheCreationTokens: 0 });
    await repo.refund(U2, 'teach_pip', D);
    expect(await usage(U2, 'teach_pip')).toMatchObject({ count: 0, input_tokens: 7 });
    expect(await repo.consume(U2, 'teach_pip', D, 2)).toEqual({ allowed: true, used: 1 });
  });

  const table = (name: string) => ({
    select: (_c: string) => {
      const f: Record<string, unknown> = {};
      const q: any = {
        eq: (k: string, v: unknown) => ((f[k] = v), q),
        maybeSingle: async () => {
          const keys = Object.keys(f);
          const r = await db.query(`select * from ${name} where ${keys.map((k, i) => `${k} = $${i + 1}`).join(' and ')}`, keys.map((k) => f[k]));
          return { data: r.rows[0] ?? null, error: null };
        },
      };
      return q;
    },
  });

  it('SupabaseEntitlementProvider reads overrides and treats expired rows as free', async () => {
    await db.exec(`insert into ai_entitlements (user_id, tier, limits) values ('${U1}', 'pro', '{"hint": 7}')`);
    const p = new SupabaseEntitlementProvider({ ...shim, from: table });
    expect(await p.entitlementFor(U1, Date.parse('2026-06-01T00:00:00Z'))).toEqual({ tier: 'pro', limits: { hint: 7 } });
    expect(await p.entitlementFor(U2, 0)).toEqual({ tier: 'free' });
    await db.exec(`update ai_entitlements set expires_at = '2026-01-01' where user_id = '${U1}'`);
    expect(await p.entitlementFor(U1, Date.parse('2026-06-01T00:00:00Z'))).toEqual({ tier: 'free' });
  });

  it('interview sessions: create, owner-only get, compare-and-set save', async () => {
    const mk = () => {
      let pendingFilters: Record<string, unknown> = {};
      const sel = (cols: string, rows?: () => Promise<any>) => {
        const q: any = {
          eq: (k: string, v: unknown) => ((pendingFilters[k] = v), q),
          maybeSingle: async () => ({ data: (await q.then()).rows[0] ?? null, error: null }),
          single: async () => ({ data: (await q.then()).rows[0], error: null }),
          then: async () => {
            const keys = Object.keys(pendingFilters);
            return db.query(`select ${cols} from ai_interview_sessions where ${keys.map((k, i) => `${k} = $${i + 1}`).join(' and ')}`, keys.map((k) => pendingFilters[k]));
          },
        };
        return q;
      };
      return {
        from: () => ({
          insert: (row: any) => ({
            select: () => ({
              single: async () => {
                const r = await db.query('insert into ai_interview_sessions (user_id, capstone_id, status, state) values ($1,$2,$3,$4) returning id,user_id,version,state', [row.user_id, row.capstone_id, row.status, JSON.stringify(row.state)]);
                return { data: r.rows[0], error: null };
              },
            }),
          }),
          select: (cols: string) => { pendingFilters = {}; return sel(cols); },
          update: (row: any) => {
            const f: Record<string, unknown> = {};
            const q: any = {
              eq: (k: string, v: unknown) => ((f[k] = v), q),
              select: async () => {
                const r = await db.query('update ai_interview_sessions set state=$1, status=$2, version=$3 where id=$4 and user_id=$5 and version=$6 returning id', [JSON.stringify(row.state), row.status, row.version, f.id, f.user_id, f.version]);
                return { data: r.rows, error: null };
              },
            };
            return q;
          },
        }),
      };
    };
    const repo = new SupabaseInterviewSessionRepository(mk());
    const s = await repo.create(U1, newInterviewState('chat'));
    expect(s).toMatchObject({ userId: U1, version: 1 });
    expect(await repo.get(U2, s.id)).toBeNull();
    expect((await repo.get(U1, s.id))!.state.capstoneId).toBe('chat');
    expect(await repo.save(s, { ...s.state, playerTurns: 1 })).toBe(true);
    expect(await repo.save(s, { ...s.state, playerTurns: 2 })).toBe(false);
    expect((await repo.get(U1, s.id))!.state.playerTurns).toBe(1);
  });

  it('deleting the user removes AI data', async () => {
    await db.exec(`delete from auth.users where id = '${U1}'`);
    expect((await db.query('select 1 from ai_usage where user_id = $1', [U1])).rows).toHaveLength(0);
    expect((await db.query('select 1 from ai_interview_sessions where user_id = $1', [U1])).rows).toHaveLength(0);
  });
});
