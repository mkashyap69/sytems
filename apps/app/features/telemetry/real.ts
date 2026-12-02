// The real telemetry (vendor backends, sanitizing, consent). Loaded on demand by ./index, so none of it is in the first-paint bundle.
import { config } from '../config/env';
import { loadConsent, shareUsage } from './consent';
import { createTelemetry, noopTelemetry } from './create';
import { createPostHogBackend } from './posthog';
import { createSentryBackend } from './sentry';
import type { Telemetry, TelemetryBackend } from './types';

export function buildTelemetry(): Telemetry {
  const backends: TelemetryBackend[] = [];
  if (config.posthogKey) backends.push(createPostHogBackend(config.posthogKey, config.posthogHost));
  if (config.sentryDsn) backends.push(createSentryBackend(config.sentryDsn));
  return backends.length === 0 ? noopTelemetry : createTelemetry({ backends, shareUsage, ready: loadConsent() });
}
