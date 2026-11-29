// Build-time configuration from Expo public env vars. With none set, sync is off and the app is an offline guest.
// Expo inlines `process.env.EXPO_PUBLIC_*` only when written out literally, so each one is read by name below.
export interface AppConfig {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  /** Base URL of the sync API; the client posts to `${syncUrl}/sync`. */
  syncUrl: string | null;
  /** Use the in-memory fake auth (tests and e2e only). */
  authFake: boolean;
  posthogKey: string | null;
  posthogHost: string | null;
  sentryDsn: string | null;
}

export type RawEnv = Record<string, string | undefined>;

const clean = (v: string | undefined): string | null => {
  const t = v?.trim();
  return t ? t : null;
};

export function parseConfig(env: RawEnv): AppConfig {
  return {
    supabaseUrl: clean(env.EXPO_PUBLIC_SUPABASE_URL)?.replace(/\/+$/, '') ?? null,
    supabaseAnonKey: clean(env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
    syncUrl: clean(env.EXPO_PUBLIC_SYNC_URL)?.replace(/\/+$/, '') ?? null,
    authFake: clean(env.EXPO_PUBLIC_AUTH_FAKE) === '1',
    posthogKey: clean(env.EXPO_PUBLIC_POSTHOG_KEY),
    posthogHost: clean(env.EXPO_PUBLIC_POSTHOG_HOST),
    sentryDsn: clean(env.EXPO_PUBLIC_SENTRY_DSN),
  };
}

export const config: AppConfig = parseConfig({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  EXPO_PUBLIC_SYNC_URL: process.env.EXPO_PUBLIC_SYNC_URL,
  EXPO_PUBLIC_AUTH_FAKE: process.env.EXPO_PUBLIC_AUTH_FAKE,
  EXPO_PUBLIC_POSTHOG_KEY: process.env.EXPO_PUBLIC_POSTHOG_KEY,
  EXPO_PUBLIC_POSTHOG_HOST: process.env.EXPO_PUBLIC_POSTHOG_HOST,
  EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
});

export interface SyncSetup {
  baseUrl: string;
  auth: 'supabase' | 'fake';
}

/** What sync needs: an auth provider and a sync URL. Anything missing means sync stays off. */
export function syncSetup(c: AppConfig): SyncSetup | null {
  const auth = c.authFake ? 'fake' : c.supabaseUrl && c.supabaseAnonKey ? 'supabase' : null;
  if (!auth) return null;
  // Supabase edge functions live under /functions/v1, so that is the default when only Supabase is configured.
  const baseUrl = c.syncUrl ?? (c.supabaseUrl ? `${c.supabaseUrl}/functions/v1` : null);
  return baseUrl ? { baseUrl, auth } : null;
}
