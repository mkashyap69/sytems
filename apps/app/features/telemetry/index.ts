// The app's telemetry singleton. With no keys configured both vendors are off and this is a no-op. With keys, calls made before
// the real implementation has loaded (./real, a separate chunk on web) are queued and replayed in order.
import { config } from '../config/env';
import type { Telemetry } from './types';

export * from './types';

const noop: Telemetry = { track() {}, screen() {}, captureError() {} };

function lazyTelemetry(): Telemetry {
  let real: Telemetry | null = null;
  const queue: ((t: Telemetry) => void)[] = [];
  const run = (c: (t: Telemetry) => void) => {
    if (real) c(real);
    else queue.push(c);
  };
  void import('./real').then(
    (m) => {
      real = m.buildTelemetry();
      for (const c of queue.splice(0)) c(real);
    },
    () => {
      queue.length = 0;
    },
  );
  return {
    track: (e, p) => run((t) => t.track(e, p)),
    screen: (n) => run((t) => t.screen(n)),
    captureError: (e, c) => run((t) => t.captureError(e, c)),
  };
}

export const telemetry: Telemetry = config.posthogKey || config.sentryDsn ? lazyTelemetry() : noop;
