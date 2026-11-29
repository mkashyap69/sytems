// Onboarding answers that are not game events: why the player is here and when to remind them. Local only.
import { getItem, setItem } from '../../platform/storage';

export type Why = 'interview' | 'work' | 'curious';
export interface Prefs {
  why: Why | null;
  /** 'HH:MM' in 24 hours, or null for no reminder. Notifications themselves come later. */
  reminderTime: string | null;
}

export const PREFS_KEY = 'stackopolis.prefs.v1';
export const DEFAULT_PREFS: Prefs = { why: null, reminderTime: null };

export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<Prefs> | null;
    const why = v?.why === 'interview' || v?.why === 'work' || v?.why === 'curious' ? v.why : null;
    const reminderTime = typeof v?.reminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.reminderTime) ? v.reminderTime : null;
    return { why, reminderTime };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function loadPrefs(): Promise<Prefs> {
  return parsePrefs(await getItem(PREFS_KEY));
}
export async function savePrefs(p: Prefs): Promise<void> {
  await setItem(PREFS_KEY, JSON.stringify(p));
}
