import type { PGlite } from '@electric-sql/pglite';
import { newInterviewState } from '@stackopolis/ai';
import { beforeAll, describe, expect, it } from 'vitest';
import { PgEntitlementProvider, PgInterviewSessionRepository, PgQuotaRepository } from '../src';
import { addUsers, migratedDb, uid } from './pg-helpers';

const U1 = uid(21);
const U2 = uid(22);
const D = '2026-06-01';

let db: PGlite;
const consume = async (u: string, route: string, limit: number, day = D) =>
  (await db.query<{ allowed: boolean; used: number }>('select * from ai_consume($1,$2,$3,$4)', [u, route, day, limit])).rows[0]!;
const usage = async (u: string, route: string, day = D) =>
  (await db.query<Record<string, unknown>>('select count, input_tokens::int as input_tokens, output_tokens::int as output_tokens, cache_read_tokens::int as cache_read_tokens from ai_usage where user_id=$1 and route=$2 and day=$3', [u, route, day])).rows[0];

beforeAll(async () => {
  db = await migratedDb();
  await addUsers(db, [U1, U2]);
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

  it('works with Firebase-style text user ids and refuses users that do not exist', async () => {
    await expect(consume('ghost', 'hint', 5)).rejects.toThrow(/foreign key/);
  });
});

describe('ai_refund and ai_record_tokens', () => {
  it('refund gives one back and never goes below zero', async () => {
    await consume(U1, 'interview_turn', 5);
    await db.query('select ai_refund($1,$2,$3)', [U1, 'interview_turn', D]);
    await db.query('select ai_refund($1,$2,$3)', [U1, 'interview_turn', D]);
    expect((await usage(U1, 'interview_turn'))!.count).toBe(0);
  });

  it('adds tokens atomically and accumulates', async () => {
    await consume(U1, 'interview_finish', 5);
    for (const [i, o, c] of [[100, 20, 50], [10, 5, 0]] as const) await db.query('select ai_record_tokens($1,$2,$3,$4,$5,$6)', [U1, 'interview_finish', D, i, o, c]);
    expect(await usage(U1, 'interview_finish')).toEqual({ count: 1, input_tokens: 110, output_tokens: 25, cache_read_tokens: 50 });
  });

  it('negative token counts are treated as zero', async () => {
    await db.query('select ai_record_tokens($1,$2,$3,$4,$5,$6)', [U2, 'teach_pip', D, -5, -1, -9]);
    expect(await usage(U2, 'teach_pip')).toEqual({ count: 0, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0 });
  });
});

describe('adapters against the real SQL', () => {
  it('PgQuotaRepository consumes, records and refunds', async () => {
    const repo = new PgQuotaRepository(db);
    expect(await repo.consume(U2, 'teach_pip', D, 2)).toEqual({ allowed: true, used: 1 });
    await repo.recordTokens(U2, 'teach_pip', D, { inputTokens: 7, outputTokens: 3, cacheReadTokens: 1, cacheCreationTokens: 0 });
    await repo.refund(U2, 'teach_pip', D);
    expect(await usage(U2, 'teach_pip')).toMatchObject({ count: 0, input_tokens: 7 });
    expect(await repo.consume(U2, 'teach_pip', D, 2)).toEqual({ allowed: true, used: 1 });
    expect(await repo.consume(U2, 'teach_pip', D, 1)).toEqual({ allowed: false, used: 1 });
  });

  it('PgQuotaRepository reservations in parallel never pass the limit', async () => {
    const repo = new PgQuotaRepository(db);
    const rs = await Promise.all(Array.from({ length: 10 }, () => repo.consume(U1, 'hint', '2026-07-01', 4)));
    expect(rs.filter((r) => r.allowed)).toHaveLength(4);
  });

  it('PgEntitlementProvider reads overrides and treats expired rows as free', async () => {
    await db.query(`insert into ai_entitlements (user_id, tier, limits) values ($1, 'pro', '{"hint": 7}')`, [U1]);
    const p = new PgEntitlementProvider(db);
    expect(await p.entitlementFor(U1, Date.parse('2026-06-01T00:00:00Z'))).toEqual({ tier: 'pro', limits: { hint: 7 } });
    expect(await p.entitlementFor(U2, 0)).toEqual({ tier: 'free' });
    await db.query(`update ai_entitlements set expires_at = '2026-01-01' where user_id = $1`, [U1]);
    expect(await p.entitlementFor(U1, Date.parse('2026-06-01T00:00:00Z'))).toEqual({ tier: 'free' });
    await db.query(`update ai_entitlements set expires_at = '2027-01-01', limits = null where user_id = $1`, [U1]);
    expect(await p.entitlementFor(U1, Date.parse('2026-06-01T00:00:00Z'))).toEqual({ tier: 'pro' });
  });

  it('interview sessions: create, owner-only get, compare-and-set save', async () => {
    const repo = new PgInterviewSessionRepository(db);
    const s = await repo.create(U1, newInterviewState('chat'));
    expect(s).toMatchObject({ userId: U1, version: 1 });
    expect(await repo.get(U2, s.id)).toBeNull();
    expect((await repo.get(U1, s.id))!.state.capstoneId).toBe('chat');
    expect(await repo.save(s, { ...s.state, playerTurns: 1 })).toBe(true);
    expect(await repo.save(s, { ...s.state, playerTurns: 2 })).toBe(false);
    const cur = (await repo.get(U1, s.id))!;
    expect(cur.state.playerTurns).toBe(1);
    expect(cur.version).toBe(2);
    expect(await repo.save({ ...cur, userId: U2 }, cur.state)).toBe(false); // another player cannot save it
  });

  it('deleting the user removes AI data', async () => {
    await db.query('delete from users where id = $1', [U1]);
    expect((await db.query('select 1 from ai_usage where user_id = $1', [U1])).rows).toHaveLength(0);
    expect((await db.query('select 1 from ai_interview_sessions where user_id = $1', [U1])).rows).toHaveLength(0);
    expect((await db.query('select 1 from ai_entitlements where user_id = $1', [U1])).rows).toHaveLength(0);
  });
});
