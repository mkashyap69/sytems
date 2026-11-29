import { sanitizeProps, sanitizeScreen, scrubText } from './sanitize';
import type { Telemetry, TelemetryBackend, TelemetryEvent, TelemetryProps } from './types';

export interface TelemetryOptions {
  backends: readonly TelemetryBackend[];
  /** "Share anonymous usage data". Gates analytics (track, screen). Crash reports are not gated. */
  shareUsage(): boolean;
  /** Resolves once the stored consent choice has been read. Analytics wait for it, so an opt-out is never missed. */
  ready?: Promise<unknown>;
}

/** Wraps vendors behind one interface: sanitizes everything, applies consent, never throws. */
export function createTelemetry({ backends, shareUsage, ready }: TelemetryOptions): Telemetry {
  let isReady = !ready;
  const waiting: (() => void)[] = [];
  void ready?.then(
    () => {
      isReady = true;
      waiting.splice(0).forEach((f) => f());
    },
    () => {
      isReady = true;
      waiting.splice(0).forEach((f) => f());
    },
  );
  const whenReady = (f: () => void) => (isReady ? f() : void waiting.push(f));
  const each = (fn: (b: TelemetryBackend) => void) => {
    for (const b of backends) {
      try {
        fn(b);
      } catch {
        // Telemetry must never break the app.
      }
    }
  };
  return {
    track(event: TelemetryEvent, props?: TelemetryProps) {
      const clean = sanitizeProps(props);
      whenReady(() => shareUsage() && each((b) => b.track?.(event, clean)));
    },
    screen(name) {
      const clean = sanitizeScreen(name);
      if (clean) whenReady(() => shareUsage() && each((b) => b.screen?.(clean)));
    },
    captureError(err, context) {
      const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'Unknown error');
      const clean = sanitizeProps(context);
      each((b) => b.captureError?.(scrubText(e.message), scrubText(e.name, 60), e.stack ? scrubText(e.stack, 4000) : undefined, clean));
    },
  };
}

export const noopTelemetry: Telemetry = { track() {}, screen() {}, captureError() {} };
