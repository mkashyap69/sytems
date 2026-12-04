// Build-time configuration from Expo public env vars. With none set, sync is off and the app is an offline guest.
// Expo inlines `process.env.EXPO_PUBLIC_*` only when written out literally, so each one is read by name below.
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export interface AppConfig {
  /** Base URL of the API (Cloud Run), used as-is: the client calls `${apiUrl}/sync`, `${apiUrl}/league`, and so on. */
  apiUrl: string | null;
  /** Firebase web config; null unless all four values are set. */
  firebase: FirebaseConfig | null;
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
  const apiKey = clean(env.EXPO_PUBLIC_FIREBASE_API_KEY);
  const authDomain = clean(env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN);
  const projectId = clean(env.EXPO_PUBLIC_FIREBASE_PROJECT_ID);
  const appId = clean(env.EXPO_PUBLIC_FIREBASE_APP_ID);
  return {
    apiUrl: clean(env.EXPO_PUBLIC_API_URL)?.replace(/\/+$/, '') ?? null,
    firebase: apiKey && authDomain && projectId && appId ? { apiKey, authDomain, projectId, appId } : null,
    authFake: clean(env.EXPO_PUBLIC_AUTH_FAKE) === '1',
    posthogKey: clean(env.EXPO_PUBLIC_POSTHOG_KEY),
    posthogHost: clean(env.EXPO_PUBLIC_POSTHOG_HOST),
    sentryDsn: clean(env.EXPO_PUBLIC_SENTRY_DSN),
  };
}

export const config: AppConfig = parseConfig({
  EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  EXPO_PUBLIC_FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  EXPO_PUBLIC_FIREBASE_APP_ID: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  EXPO_PUBLIC_AUTH_FAKE: process.env.EXPO_PUBLIC_AUTH_FAKE,
  EXPO_PUBLIC_POSTHOG_KEY: process.env.EXPO_PUBLIC_POSTHOG_KEY,
  EXPO_PUBLIC_POSTHOG_HOST: process.env.EXPO_PUBLIC_POSTHOG_HOST,
  EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
});

export interface SyncSetup {
  baseUrl: string;
  auth: 'firebase' | 'fake';
}

/** What sync needs: an auth provider (Firebase, or the fake one) and the API URL. Anything missing means sync stays off. */
export function syncSetup(c: AppConfig): SyncSetup | null {
  const auth = c.authFake ? 'fake' : c.firebase ? 'firebase' : null;
  return auth && c.apiUrl ? { baseUrl: c.apiUrl, auth } : null;
}
