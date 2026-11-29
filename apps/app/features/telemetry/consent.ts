// "Share anonymous usage data": on by default. Crash reports are not affected (they are only enabled when configured).
import { useSyncExternalStore } from 'react';
import { getItem, setItem } from '../../platform/storage';

export const CONSENT_KEY = 'stackopolis.telemetry.shareUsage.v1';

export function parseConsent(raw: string | null): boolean {
  return raw !== 'off';
}

let value = true;
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function loadConsent(): Promise<void> {
  loaded ??= getItem(CONSENT_KEY).then((raw) => {
    value = parseConsent(raw);
    listeners.forEach((l) => l());
  });
  return loaded;
}
export const shareUsage = (): boolean => value;
export function setShareUsage(on: boolean): void {
  value = on;
  void setItem(CONSENT_KEY, on ? 'on' : 'off');
  listeners.forEach((l) => l());
}
export function useShareUsage(): boolean {
  return useSyncExternalStore(
    (l) => {
      void loadConsent();
      listeners.add(l);
      return () => listeners.delete(l);
    },
    shareUsage,
    shareUsage,
  );
}
