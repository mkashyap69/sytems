// Mounted once in the root layout: starts sync, reports screens and the streak repair, forwards unhandled errors.
import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { streakInfo } from '@stackopolis/game-core/core';
import { usePlayer } from '../progress';
import { useReminderScheduling } from '../reminders/runtime';
import { startServices } from '../sync/runtime';
import { telemetry } from './index';
import { streakWasRepaired } from './streak';

export function AppServices() {
  const path = usePathname();
  const { state, now, ready } = usePlayer();
  useReminderScheduling();

  useEffect(() => {
    startServices();
    // Web: report errors nobody caught. Native: Sentry installs its own handler when configured.
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onError = (e: ErrorEvent) => telemetry.captureError(e.error ?? e.message);
      const onRejection = (e: PromiseRejectionEvent) => telemetry.captureError(e.reason);
      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
      return () => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    // Route names only (like "/level/[id]" would need the pattern); strip ids to keep it anonymous and low-cardinality.
    const name = path === '/' ? 'home' : path.replace(/^\//, '').replace(/^level\/.+/, 'level');
    telemetry.screen(name);
  }, [path]);

  const prev = useRef<{ repairing: boolean } | null>(null);
  useEffect(() => {
    if (!ready) return;
    const info = streakInfo(state, now);
    const next = { repairing: info.repair !== null, streak: info.current };
    if (streakWasRepaired(prev.current, next)) telemetry.track('streak_repaired', { streak: next.streak });
    prev.current = next;
  }, [state, now, ready]);

  return null;
}
