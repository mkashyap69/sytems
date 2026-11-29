// The app's telemetry singleton. With no keys configured both vendors are off and this is a no-op.
import { config } from '../config/env';
import { loadConsent, shareUsage } from './consent';
import { createTelemetry, noopTelemetry } from './create';
import { createPostHogBackend } from './posthog';
import { createSentryBackend } from './sentry';
import type { Telemetry, TelemetryBackend } from './types';

export * from './types';

function build(): Telemetry {
  const backends: TelemetryBackend[] = [];
  if (config.posthogKey) backends.push(createPostHogBackend(config.posthogKey, config.posthogHost));
  if (config.sentryDsn) backends.push(createSentryBackend(config.sentryDsn));
  return backends.length === 0 ? noopTelemetry : createTelemetry({ backends, shareUsage, ready: loadConsent() });
}

export const telemetry: Telemetry = build();
