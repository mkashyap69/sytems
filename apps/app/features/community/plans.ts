// Plans and upgrade, the pure parts: what free and Pro include (docs/05 open decision 4), what the player has now, and
// where an Upgrade button goes. Purchases happen in the store or on the checkout page; the server webhook updates the
// entitlement, so this app only reads it.
import type { Entitlements, Feature } from '@stackopolis/api-client';
import { MAX_FREEZES } from '@stackopolis/game-core/core';

export interface PlanRow {
  title: string;
  /** What it is, in plain words. */
  plain: string;
  free: string;
  pro: string;
  feature?: Feature;
}

export const PLAN_ROWS: readonly PlanRow[] = [
  { title: 'The core path', plain: 'Every level, Morning Rounds, Daily Incident, leagues, the gallery, friends and reviews.', free: 'All of it, free forever', pro: 'All of it' },
  { title: 'AI mock interviews', plain: 'Practice a system design interview with Wren, who asks and follows up.', free: 'A small taste (1 a day)', pro: 'Up to 10 a day', feature: 'ai_mock_interviews' },
  { title: 'Higher AI limits', plain: 'Hints and Teach Pip answers from the AI helper.', free: '20 hints and 10 Teach Pip a day', pro: '200 hints and 100 Teach Pip a day', feature: 'ai_mock_interviews' },
  { title: 'Expeditions', plain: 'Grand builds of famous systems, one long expedition at a time.', free: 'Not included', pro: 'Included', feature: 'expeditions' },
  { title: 'Unlimited streak freezes', plain: 'A freeze protects your streak on a day you miss.', free: `Hold up to ${MAX_FREEZES}`, pro: 'No cap', feature: 'unlimited_freezes' },
  { title: 'Sprint mode', plain: 'Short, timed interview practice rounds (Interview Sprint).', free: 'Not included', pro: 'Included', feature: 'sprint_mode' },
];

export type PlanView =
  | { kind: 'unknown'; headline: string; detail: string }
  | { kind: 'free'; headline: string; detail: string }
  | { kind: 'pro'; headline: string; detail: string };

const SOURCE: Record<NonNullable<Entitlements['source']>, string> = {
  app_store: 'the App Store',
  play: 'Google Play',
  stripe: 'the web checkout',
  team: 'your team',
};

export function planView(e: Entitlements | null, now: number): PlanView {
  if (!e) return { kind: 'unknown', headline: 'Your plan', detail: 'Sign in and connect to see your plan.' };
  if (e.plan === 'pro') {
    const until = e.expiresAt ? ` Renews or ends on ${e.expiresAt.slice(0, 10)}.` : '';
    const from = e.source ? ` Through ${SOURCE[e.source]}.` : '';
    const expired = e.expiresAt && Date.parse(e.expiresAt) <= now;
    return { kind: 'pro', headline: expired ? 'Pro has ended' : 'You have Stackopolis Pro', detail: `Everything below is unlocked.${from}${until}` };
  }
  return { kind: 'free', headline: 'You are on the free plan', detail: 'The whole core path is yours. Pro adds the extras below.' };
}

/** The checkout page, from EXPO_PUBLIC_CHECKOUT_URL. Only http and https addresses count. */
export function checkoutUrl(raw: string | undefined | null): string | null {
  const t = raw?.trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export type UpgradeAction =
  | { kind: 'open-web'; url: string }
  /** TODO(revenuecat): native purchases go through RevenueCat; until then there is nothing to open. */
  | { kind: 'native-soon'; message: string }
  | { kind: 'not-set-up'; message: string };

export function upgradeAction(platform: 'web' | 'ios' | 'android', url: string | null): UpgradeAction {
  if (platform !== 'web') return { kind: 'native-soon', message: 'Buying Pro inside the app is coming soon. Nothing was charged.' };
  return url ? { kind: 'open-web', url } : { kind: 'not-set-up', message: 'Checkout is not switched on yet. Nothing was charged.' };
}
