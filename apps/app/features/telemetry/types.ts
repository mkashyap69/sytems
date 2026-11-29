// A tiny telemetry interface. No personal data: no emails, names or free text, ever (see sanitize.ts).
/** The funnel events Phase 1 needs. Add a name here before tracking a new one. */
export type TelemetryEvent =
  | 'onboarding_step'
  | 'onboarding_completed'
  | 'level_started'
  | 'beat_completed'
  | 'level_completed'
  | 'review_session_completed'
  | 'session_started'
  | 'session_finished'
  | 'streak_repaired'
  | 'account_upgrade_started'
  | 'account_upgraded';

export type TelemetryValue = string | number | boolean;
export type TelemetryProps = Record<string, TelemetryValue>;

export interface Telemetry {
  track(event: TelemetryEvent, props?: TelemetryProps): void;
  screen(name: string): void;
  captureError(err: unknown, context?: TelemetryProps): void;
}

/** A vendor behind the interface (PostHog, Sentry). Receives only sanitized data. */
export interface TelemetryBackend {
  track?(event: string, props: TelemetryProps): void;
  screen?(name: string): void;
  captureError?(message: string, name: string, stack: string | undefined, context: TelemetryProps): void;
}
