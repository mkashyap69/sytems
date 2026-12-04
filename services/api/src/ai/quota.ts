import type { LlmUsage } from '@stackopolis/ai';

/** Quota route keys (stored in ai_usage.route). */
export const QUOTA_ROUTES = ['teach_pip', 'interview_start', 'interview_turn', 'interview_finish', 'hint'] as const;
export type QuotaRoute = (typeof QUOTA_ROUTES)[number];
export type QuotaLimits = Record<QuotaRoute, number>;
export type Tier = 'free' | 'pro';

/**
 * Daily limits per route (UTC day), in one place. Free tier is deliberately small: an Opus-class call costs real money.
 * docs/05 decision 4 expects AI mock interviews to move behind a subscription; the free tier keeps a taste of them.
 */
export const QUOTA_TIERS: Record<Tier, QuotaLimits> = {
  free: { teach_pip: 10, hint: 20, interview_start: 1, interview_turn: 40, interview_finish: 1 },
  pro: { teach_pip: 100, hint: 200, interview_start: 10, interview_turn: 400, interview_finish: 10 },
};

export interface Entitlement {
  tier: Tier;
  /** Per-route overrides on top of the tier. */
  limits?: Partial<QuotaLimits>;
}

/** The hook monetization will implement (for example from a subscription table). Default: everyone is free. */
export interface EntitlementProvider {
  entitlementFor(userId: string, now: number): Promise<Entitlement>;
}

export const freeTierOnly: EntitlementProvider = { entitlementFor: async () => ({ tier: 'free' }) };

export function limitFor(e: Entitlement, route: QuotaRoute): number {
  const o = e.limits?.[route];
  return typeof o === 'number' && Number.isFinite(o) && o >= 0 ? Math.floor(o) : QUOTA_TIERS[e.tier][route];
}

export interface ConsumeResult {
  allowed: boolean;
  /** Calls used today, including this one when allowed. */
  used: number;
}

/** Persistence port for quotas. consume() must be atomic. */
export interface QuotaRepository {
  consume(userId: string, route: QuotaRoute, day: string, limit: number): Promise<ConsumeResult>;
  refund(userId: string, route: QuotaRoute, day: string): Promise<void>;
  recordTokens(userId: string, route: QuotaRoute, day: string, usage: LlmUsage): Promise<void>;
}

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
/** Next UTC midnight, when the day's counts reset. */
export const nextResetAt = (ms: number): string => {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
};

const ROUTE_WORDS: Record<QuotaRoute, string> = {
  teach_pip: 'Teach Pip checks',
  hint: 'hints',
  interview_start: 'mock interviews',
  interview_turn: 'mock interview replies',
  interview_finish: 'interview scorecards',
};
export const quotaMessage = (route: QuotaRoute, limit: number): string =>
  `You have used all ${limit} of today's ${ROUTE_WORDS[route]}. They come back at midnight UTC. You can still compare your answer with the model answer and the checklist.`;

/** In-memory implementation for tests and local runs. */
export class MemoryQuotaRepository implements QuotaRepository {
  readonly rows = new Map<string, { count: number; input: number; output: number; cacheRead: number }>();
  private row(u: string, r: string, d: string) {
    const k = `${u}|${r}|${d}`;
    let v = this.rows.get(k);
    if (!v) this.rows.set(k, (v = { count: 0, input: 0, output: 0, cacheRead: 0 }));
    return v;
  }
  async consume(u: string, r: QuotaRoute, d: string, limit: number): Promise<ConsumeResult> {
    const v = this.row(u, r, d);
    if (limit <= 0 || v.count >= limit) return { allowed: false, used: v.count };
    v.count += 1;
    return { allowed: true, used: v.count };
  }
  async refund(u: string, r: QuotaRoute, d: string): Promise<void> {
    const v = this.row(u, r, d);
    v.count = Math.max(0, v.count - 1);
  }
  async recordTokens(u: string, r: QuotaRoute, d: string, usage: LlmUsage): Promise<void> {
    const v = this.row(u, r, d);
    v.input += usage.inputTokens;
    v.output += usage.outputTokens;
    v.cacheRead += usage.cacheReadTokens;
  }
  get(u: string, r: QuotaRoute, d: string) {
    return this.rows.get(`${u}|${r}|${d}`);
  }
}
