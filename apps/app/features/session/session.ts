import { useSyncExternalStore } from 'react';

/** Nightly session length: 12 minutes. */
export const SESSION_SECONDS = 12 * 60;

export function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// A tiny shared store so Home shows the same timer the level counts down.
let remaining = SESSION_SECONDS;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function tickSession(deltaSec = 1) {
  if (remaining <= 0) return;
  remaining = Math.max(0, remaining - deltaSec);
  emit();
}
export function resetSession() {
  remaining = SESSION_SECONDS;
  emit();
}
/** Seconds the timer has counted since a given reading (used to record session minutes). */
export function elapsedSince(startRemaining: number): number {
  return Math.max(0, startRemaining - remaining);
}
export function getRemaining() {
  return remaining;
}
export function useSessionRemaining(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => remaining,
    () => remaining,
  );
}
