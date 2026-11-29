// PostHog backend (posthog-react-native). Created only when EXPO_PUBLIC_POSTHOG_KEY is set; loaded lazily.
// Anonymous: no identify() call, so events carry a random device id and nothing about the person.
import type { TelemetryBackend } from './types';

export function createPostHogBackend(key: string, host: string | null): TelemetryBackend {
  type Client = { capture(e: string, p?: Record<string, unknown>): void; screen?(n: string): void };
  let client: Promise<Client | null> | null = null;
  const get = () =>
    (client ??= import('posthog-react-native')
      .then(({ PostHog }) => new PostHog(key, { host: host ?? 'https://us.i.posthog.com', disableGeoip: true, captureAppLifecycleEvents: false }) as unknown as Client)
      .catch(() => null));
  return {
    track: (event, props) => void get().then((c) => c?.capture(event, props)),
    screen: (name) => void get().then((c) => c?.capture('$screen', { $screen_name: name })),
  };
}
