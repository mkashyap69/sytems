// Sentry backend (@sentry/react-native; also runs on web through its browser layer). Created only when
// EXPO_PUBLIC_SENTRY_DSN is set. Loaded lazily. No personal data: sendDefaultPii off, no user is set.
import type { TelemetryBackend } from './types';

export function createSentryBackend(dsn: string): TelemetryBackend {
  type Sentry = typeof import('@sentry/react-native');
  let sentry: Promise<Sentry | null> | null = null;
  const get = () =>
    (sentry ??= import('@sentry/react-native')
      .then((S) => {
        S.init({ dsn, sendDefaultPii: false, tracesSampleRate: 0, attachScreenshot: false, enableAutoSessionTracking: true });
        return S;
      })
      .catch(() => null));
  void get(); // start early so crashes before the first report are caught too
  return {
    captureError: (message, name, stack, context) =>
      void get().then((S) => {
        if (!S) return;
        const err = new Error(message);
        err.name = name;
        if (stack) err.stack = stack;
        S.captureException(err, { extra: context });
      }),
  };
}
