// The app's reminder service. Native: schedules local notifications and keeps them in step with progress.
// Web: only the in-app banner. Everything is inert until onboarding is done and a reminder time is chosen.
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { notificationsModule } from '../../platform/notifications';
import { getItem, setItem } from '../../platform/storage';
import { loadPrefs } from '../onboarding/prefs';
import { appNow } from '../progress/clock';
import { usePlayer } from '../progress';
import { createReminderAdapter, reminderSettings, type ReminderSettings } from './adapter';
import { dueBanner, type DueBanner } from './banner';

export const reminders = createReminderAdapter({ module: notificationsModule, storage: { getItem, setItem }, now: appNow });

const DISMISSED_KEY = 'stackopolis.reminders.dismissed.v1';

async function currentSettings(): Promise<ReminderSettings> {
  return reminderSettings((await loadPrefs()).reminderTime);
}

/** The end of onboarding's reminder step: save the choice, then ask for permission (native) and schedule. */
export async function enableReminders(reminderTime: string | null): Promise<'granted' | 'denied' | 'undetermined' | 'off'> {
  if (reminderTime === null) return 'off';
  if (!reminders.supported) return 'granted'; // web: the banner needs no permission
  return reminders.requestPermission();
}

let started = false;
/** Mount once (root layout): listens for taps and keeps the schedule current on native. */
export function useReminderScheduling(): void {
  const { state, ready } = usePlayer();
  useEffect(() => {
    if (started || !reminders.supported) return;
    started = true;
    void reminders.start();
  }, []);
  useEffect(() => {
    if (!ready || !state.settings.onboarded || !reminders.supported) return;
    const run = () => void currentSettings().then((s) => reminders.sync(state, s)).catch(() => {});
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [state, ready]);
}

/** Web only: the reminder that is due now, or null. */
export function useReminderBanner(): { banner: DueBanner | null; dismiss: () => void } {
  const { state, ready, now } = usePlayer();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    void currentSettings().then(setSettings);
    void getItem(DISMISSED_KEY).then((raw) => {
      try {
        setDismissed(new Set(raw ? (JSON.parse(raw) as string[]) : []));
      } catch {
        setDismissed(new Set());
      }
    });
  }, []);
  const banner = Platform.OS === 'web' && ready && state.settings.onboarded && settings ? dueBanner(state, settings, now, dismissed) : null;
  return {
    banner,
    dismiss() {
      if (!banner) return;
      const next = new Set(dismissed).add(banner.key);
      setDismissed(next);
      // Keep only recent keys ("YYYY-MM-DD:kind") so the list does not grow forever.
      void setItem(DISMISSED_KEY, JSON.stringify([...next].sort().slice(-14)));
    },
  };
}
