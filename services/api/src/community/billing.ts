import { MAX_FREEZES } from '@stackopolis/game-core';
import type { Entitlement, EntitlementProvider } from '../ai/quota';
import type { Ctx, CommunityDeps } from './context';
import { UniqueViolation, selectOne } from './db';
import type { Db } from './db';
import { fail, hmacSha256Hex, iso, ok, safeEqual, UUID } from './util';
import type { Reply } from './util';

/**
 * What a subscription unlocks (docs/05 open decision 4). The core path (levels, reviews, Daily Incident, leagues,
 * gallery, friends) stays free forever. Gates:
 * - ai_mock_interviews: Wren beyond the free taste (see QUOTA_TIERS in ai/quota.ts: pro gets 10 starts a day)
 * - expeditions: the famous-system Grand Expeditions
 * - unlimited_freezes: no cap on streak freezes (free players hold at most MAX_FREEZES)
 * - sprint_mode: Interview Sprint
 */
export const FEATURES = ['ai_mock_interviews', 'expeditions', 'unlimited_freezes', 'sprint_mode'] as const;
export type Feature = (typeof FEATURES)[number];
export type Plan = 'free' | 'pro';
export type EntitlementSource = 'app_store' | 'play' | 'stripe' | 'team';

export const PRO_FEATURES: readonly Feature[] = FEATURES;
export const featuresFor = (plan: Plan): Feature[] => (plan === 'pro' ? [...PRO_FEATURES] : []);

export interface ResolvedEntitlement {
  plan: Plan;
  source: EntitlementSource | null;
  /** ISO time the access ends; null for open-ended or free. */
  expiresAt: string | null;
}
const FREE: ResolvedEntitlement = { plan: 'free', source: null, expiresAt: null };

/** The best of: my own subscription, or a seat in a team whose plan is active. Expired rows count as free. */
export async function resolveEntitlement(db: Db, userId: string, now: number): Promise<ResolvedEntitlement> {
  let best: ResolvedEntitlement = FREE;
  const rank = (e: ResolvedEntitlement) => (e.plan === 'free' ? -1 : e.expiresAt === null ? Infinity : Date.parse(e.expiresAt));

  const own = await selectOne(db, 'entitlements', { user_id: userId });
  if (own && own.plan === 'pro' && (own.expires_at == null || Date.parse(own.expires_at) > now)) {
    best = { plan: 'pro', source: own.source ?? null, expiresAt: own.expires_at ?? null };
  }
  for (const m of await db.select('org_members', { user_id: userId })) {
    const org = await selectOne(db, 'orgs', { id: m.org_id });
    if (!org || !org.plan_expires_at || Date.parse(org.plan_expires_at) <= now || org.seats <= 0) continue;
    // Seats go to the longest-standing members first, so shrinking a plan never locks out the whole team.
    const seated = (await db.select('org_members', { org_id: org.id }, { order: [{ col: 'joined_at' }, { col: 'id' }] })).slice(0, org.seats);
    if (!seated.some((s) => s.user_id === userId)) continue;
    const t: ResolvedEntitlement = { plan: 'pro', source: 'team', expiresAt: org.plan_expires_at };
    if (rank(t) > rank(best)) best = t;
  }
  return best;
}

/** Null when the player has the feature, else a 402 reply for the handler to return. */
export async function requireFeature(db: Db, userId: string, feature: Feature, now: number): Promise<Reply | null> {
  const e = await resolveEntitlement(db, userId, now);
  return featuresFor(e.plan).includes(feature)
    ? null
    : fail(402, 'pro_required', 'This is part of Stackopolis Pro. The core path is free forever.');
}

/** Plugs the entitlements table (and team seats) into the AI quota system. Pro players get the pro quotas. */
export class DbEntitlementProvider implements EntitlementProvider {
  constructor(
    private readonly db: Db,
    /** Optional per-route overrides (the older ai_entitlements table) are layered on top. */
    private readonly inner?: EntitlementProvider,
  ) {}
  async entitlementFor(userId: string, now: number): Promise<Entitlement> {
    const base = this.inner ? await this.inner.entitlementFor(userId, now) : { tier: 'free' as const };
    const e = await resolveEntitlement(this.db, userId, now);
    return e.plan === 'pro' ? { ...base, tier: 'pro' } : base;
  }
}

/** GET /me/entitlements. */
export async function getMyEntitlements(c: Ctx): Promise<Reply> {
  const e = await resolveEntitlement(c.deps.db, c.userId, c.now);
  const features = featuresFor(e.plan);
  return ok({
    plan: e.plan,
    source: e.source,
    expiresAt: e.expiresAt,
    features: Object.fromEntries(FEATURES.map((f) => [f, features.includes(f)])) as Record<Feature, boolean>,
    gated: [...FEATURES],
    limits: { maxFreezes: e.plan === 'pro' ? null : MAX_FREEZES },
  });
}

// ---- Webhooks ----

type Outcome = { plan: Plan; source: EntitlementSource | null; expiresAt: number | null; eventAt: number };

/** Apply a provider result. Stale (older than the last applied) events are ignored. Returns whether it changed anything. */
async function applyEntitlement(db: Db, userId: string, o: Outcome): Promise<boolean> {
  const prev = await selectOne(db, 'entitlements', { user_id: userId });
  if (prev?.provider_event_at && o.eventAt < Date.parse(prev.provider_event_at)) return false;
  await db.upsert(
    'entitlements',
    { user_id: userId, plan: o.plan, source: o.source, expires_at: o.expiresAt === null ? null : iso(o.expiresAt), provider_event_at: iso(o.eventAt), updated_at: iso(o.eventAt) },
    ['user_id'],
  );
  return true;
}

async function userExists(db: Db, userId: unknown): Promise<boolean> {
  return typeof userId === 'string' && UUID.safeParse(userId).success && (await selectOne(db, 'profiles', { user_id: userId })) !== null;
}

/**
 * Run `apply` at most once per (provider, event id). The marker is written first, so a duplicate delivery (even a
 * parallel one) cannot apply twice; if `apply` throws the marker is removed so the provider's retry can succeed.
 */
async function once(db: Db, provider: 'stripe' | 'revenuecat', eventId: string, now: number, apply: () => Promise<string>): Promise<Reply> {
  try {
    await db.insert('billing_events', { provider, event_id: eventId, received_at: iso(now) });
  } catch (e) {
    if (e instanceof UniqueViolation) return ok({ status: 'duplicate' });
    throw e;
  }
  try {
    return ok({ status: await apply() });
  } catch (e) {
    await db.delete('billing_events', { provider, event_id: eventId });
    throw e;
  }
}

const STRIPE_TOLERANCE_MS = 5 * 60_000;

/** Verify a `Stripe-Signature` header: t=<unix>,v1=<hmac sha256 of "t.body">. */
export async function verifyStripeSignature(raw: string, header: string | null, secret: string, now: number): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v ?? '');
  if (!t || !/^\d+$/.test(t) || !sigs.length) return false;
  if (Math.abs(now - Number(t) * 1000) > STRIPE_TOLERANCE_MS) return false;
  const expected = await hmacSha256Hex(secret, `${t}.${raw}`);
  return sigs.some((s) => safeEqual(s, expected));
}

interface StripeEvent {
  id?: unknown;
  type?: unknown;
  created?: unknown;
  data?: { object?: Record<string, any> };
}

const STRIPE_LIVE = new Set(['active', 'trialing', 'past_due']);

/**
 * POST /webhooks/stripe. Needs STRIPE_WEBHOOK_SECRET. Handles customer.subscription.created/updated/deleted.
 * Checkout must set subscription_data.metadata.user_id (a player) or metadata.org_id (a team; seats = quantity).
 */
export async function stripeWebhook(deps: CommunityDeps, raw: string, signature: string | null): Promise<Reply> {
  if (!deps.stripeWebhookSecret) return fail(503, 'not_configured', 'Stripe webhooks are not configured.');
  const now = deps.now();
  if (!(await verifyStripeSignature(raw, signature, deps.stripeWebhookSecret, now))) return fail(400, 'bad_signature', 'Signature check failed.');
  let ev: StripeEvent;
  try {
    ev = JSON.parse(raw) as StripeEvent;
  } catch {
    return fail(400, 'invalid_json', 'Body is not JSON.');
  }
  if (typeof ev.id !== 'string' || typeof ev.type !== 'string') return fail(400, 'invalid_event', 'Missing event id or type.');
  const type = ev.type;
  const obj = ev.data?.object ?? {};
  return once(deps.db, 'stripe', ev.id, now, async () => {
    if (!/^customer\.subscription\.(created|updated|deleted)$/.test(type)) return 'ignored';
    const eventAt = (typeof ev.created === 'number' ? ev.created : now / 1000) * 1000;
    const live = type !== 'customer.subscription.deleted' && STRIPE_LIVE.has(String(obj.status));
    const periodEnd = typeof obj.current_period_end === 'number' ? obj.current_period_end * 1000 : (obj.items?.data?.[0]?.current_period_end ?? 0) * 1000;
    const until = live ? periodEnd : Math.min(now, eventAt);
    if (live && !(periodEnd > 0)) return 'ignored';
    const meta = (obj.metadata ?? {}) as Record<string, unknown>;

    if (typeof meta.org_id === 'string' && UUID.safeParse(meta.org_id).success) {
      const org = await selectOne(deps.db, 'orgs', { id: meta.org_id });
      if (!org) return 'ignored';
      const qty = Number(obj.quantity ?? obj.items?.data?.[0]?.quantity ?? 0);
      await deps.db.update('orgs', { id: org.id }, { seats: live && Number.isInteger(qty) && qty > 0 ? qty : 0, plan_expires_at: live ? iso(until) : null });
      return 'applied';
    }
    if (!(await userExists(deps.db, meta.user_id))) return 'ignored';
    const changed = await applyEntitlement(deps.db, meta.user_id as string, { plan: live ? 'pro' : 'free', source: 'stripe', expiresAt: until, eventAt });
    return changed ? 'applied' : 'stale';
  });
}

interface RevenueCatBody {
  event?: {
    id?: unknown;
    type?: unknown;
    app_user_id?: unknown;
    store?: unknown;
    expiration_at_ms?: unknown;
    event_timestamp_ms?: unknown;
  };
}

const RC_GRANT = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE']);
const RC_STORE: Record<string, EntitlementSource> = { APP_STORE: 'app_store', MAC_APP_STORE: 'app_store', PLAY_STORE: 'play', STRIPE: 'stripe' };

/**
 * RevenueCat can send the Authorization header you configure in its dashboard, and we also accept an HMAC-SHA256
 * (hex) of the raw body in `X-RevenueCat-Signature`, keyed with the same secret. Either one passes.
 */
export async function verifyRevenueCat(raw: string, headers: { authorization: string | null; signature: string | null }, secret: string): Promise<boolean> {
  if (headers.authorization && (safeEqual(headers.authorization, secret) || safeEqual(headers.authorization, `Bearer ${secret}`))) return true;
  if (headers.signature) return safeEqual(headers.signature.trim().toLowerCase(), await hmacSha256Hex(secret, raw));
  return false;
}

/** POST /webhooks/revenuecat. Needs REVENUECAT_WEBHOOK_SECRET. app_user_id must be the Supabase user id. */
export async function revenueCatWebhook(deps: CommunityDeps, raw: string, headers: { authorization: string | null; signature: string | null }): Promise<Reply> {
  if (!deps.revenueCatWebhookSecret) return fail(503, 'not_configured', 'RevenueCat webhooks are not configured.');
  if (!(await verifyRevenueCat(raw, headers, deps.revenueCatWebhookSecret))) return fail(400, 'bad_signature', 'Signature check failed.');
  let body: RevenueCatBody;
  try {
    body = JSON.parse(raw) as RevenueCatBody;
  } catch {
    return fail(400, 'invalid_json', 'Body is not JSON.');
  }
  const e = body.event;
  if (!e || typeof e.id !== 'string' || typeof e.type !== 'string') return fail(400, 'invalid_event', 'Missing event id or type.');
  const now = deps.now();
  return once(deps.db, 'revenuecat', e.id, now, async () => {
    const eventAt = typeof e.event_timestamp_ms === 'number' ? e.event_timestamp_ms : now;
    const source = typeof e.store === 'string' ? (RC_STORE[e.store] ?? null) : null;
    let outcome: Outcome;
    if (RC_GRANT.has(e.type as string) && typeof e.expiration_at_ms === 'number' && e.expiration_at_ms > now) {
      outcome = { plan: 'pro', source, expiresAt: e.expiration_at_ms, eventAt };
    } else if (e.type === 'EXPIRATION') {
      outcome = { plan: 'free', source, expiresAt: Math.min(now, eventAt), eventAt };
    } else {
      // CANCELLATION keeps access until the paid period ends; BILLING_ISSUE keeps the grace period; others are not ours.
      return 'ignored';
    }
    if (!(await userExists(deps.db, e.app_user_id))) return 'ignored';
    return (await applyEntitlement(deps.db, e.app_user_id as string, outcome)) ? 'applied' : 'stale';
  });
}
