import type { InterviewState, LlmUsage } from '@stackopolis/ai';
import type { ConsumeResult, Entitlement, EntitlementProvider, QuotaLimits, QuotaRepository, QuotaRoute, Tier } from '../ai/quota';
import type { InterviewSession, InterviewSessionRepository } from '../ai/sessions';
import { param, toMs } from './sql';
import type { Sql } from './sql';

/** Quotas over the SQL functions in 0004_ai.sql (ai_consume is atomic, so parallel calls never pass the limit). */
export class PgQuotaRepository implements QuotaRepository {
  constructor(private readonly sql: Sql) {}
  async consume(userId: string, route: QuotaRoute, day: string, limit: number): Promise<ConsumeResult> {
    const r = await this.sql.query<{ allowed: boolean; used: number }>('select * from ai_consume($1, $2, $3::date, $4)', [userId, route, day, limit]);
    const row = r.rows[0];
    if (!row) throw new Error('ai_consume: no result');
    return { allowed: row.allowed, used: row.used };
  }
  async refund(userId: string, route: QuotaRoute, day: string): Promise<void> {
    await this.sql.query('select ai_refund($1, $2, $3::date)', [userId, route, day]);
  }
  async recordTokens(userId: string, route: QuotaRoute, day: string, u: LlmUsage): Promise<void> {
    await this.sql.query('select ai_record_tokens($1, $2, $3::date, $4, $5, $6)', [userId, route, day, u.inputTokens, u.outputTokens, u.cacheReadTokens]);
  }
}

/** Reads ai_entitlements (empty until monetization ships, so everyone is free). Expired rows count as free. */
export class PgEntitlementProvider implements EntitlementProvider {
  constructor(private readonly sql: Sql) {}
  async entitlementFor(userId: string, now: number): Promise<Entitlement> {
    const r = await this.sql.query<{ tier: Tier; limits: Partial<QuotaLimits> | null; expires_at: string | Date | null }>(
      'select tier, limits, expires_at from ai_entitlements where user_id = $1',
      [userId],
    );
    const row = r.rows[0];
    if (!row || (row.expires_at && toMs(row.expires_at) <= now)) return { tier: 'free' };
    return { tier: row.tier, ...(row.limits ? { limits: row.limits } : {}) };
  }
}

interface Row {
  id: string;
  user_id: string;
  version: number;
  state: InterviewState;
}
const toSession = (r: Row): InterviewSession => ({ id: r.id, userId: r.user_id, version: r.version, state: r.state });

/** Every query filters by user_id, so one player can never read or write another's session. */
export class PgInterviewSessionRepository implements InterviewSessionRepository {
  constructor(private readonly sql: Sql) {}
  async create(userId: string, state: InterviewState): Promise<InterviewSession> {
    const r = await this.sql.query<Row>(
      'insert into ai_interview_sessions (user_id, capstone_id, status, state) values ($1, $2, $3, $4) returning id, user_id, version, state',
      [userId, state.capstoneId, state.status, param(state)],
    );
    return toSession(r.rows[0]!);
  }
  async get(userId: string, id: string): Promise<InterviewSession | null> {
    const r = await this.sql.query<Row>('select id, user_id, version, state from ai_interview_sessions where id = $1 and user_id = $2', [id, userId]);
    return r.rows[0] ? toSession(r.rows[0]) : null;
  }
  async save(session: InterviewSession, next: InterviewState): Promise<boolean> {
    const r = await this.sql.query(
      `update ai_interview_sessions set state = $1, status = $2, version = version + 1, updated_at = now()
       where id = $3 and user_id = $4 and version = $5 returning id`,
      [param(next), next.status, session.id, session.userId, session.version],
    );
    return r.rows.length === 1;
  }
}
