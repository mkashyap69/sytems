// The player's Interview Sprint choice (target date, length) and a daily readiness snapshot for the trend. Local to this device:
// progress itself is never stored here, it is read from the event log (see view.ts).
import { useSyncExternalStore } from 'react';
import { SPRINT_LENGTHS, isSprintDate, recordSnapshot, type ReadinessPoint, type SprintLength } from '@stackopolis/dojo/sprint';
import { getItem, setItem } from '../../platform/storage';

export const SPRINT_KEY = 'stackopolis.sprint.v1';

export interface SprintPrefs {
  /** The interview date, or null when no sprint is planned. */
  targetDate: string | null;
  length: SprintLength;
  /** The day the player started the sprint (readiness trend counts from here). */
  startedOn: string | null;
  history: ReadinessPoint[];
}
export const NO_SPRINT: SprintPrefs = { targetDate: null, length: 14, startedOn: null, history: [] };

export function parseSprintPrefs(raw: string | null): SprintPrefs {
  if (!raw) return NO_SPRINT;
  try {
    const v = JSON.parse(raw) as Partial<SprintPrefs> | null;
    const targetDate = typeof v?.targetDate === 'string' && isSprintDate(v.targetDate) ? v.targetDate : null;
    const length = SPRINT_LENGTHS.find((l) => l === v?.length) ?? 14;
    const startedOn = typeof v?.startedOn === 'string' && isSprintDate(v.startedOn) ? v.startedOn : null;
    const history = Array.isArray(v?.history)
      ? v.history.filter((p): p is ReadinessPoint => !!p && typeof p.date === 'string' && isSprintDate(p.date) && typeof p.readiness === 'number' && Number.isFinite(p.readiness))
      : [];
    return { targetDate, length, startedOn: targetDate ? startedOn : null, history: targetDate ? history : [] };
  } catch {
    return NO_SPRINT;
  }
}

let current: SprintPrefs = NO_SPRINT;
let loaded = false;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): Promise<void> {
  pending ??= getItem(SPRINT_KEY).then((raw) => {
    current = parseSprintPrefs(raw);
    loaded = true;
    for (const l of listeners) l();
  });
  return pending;
}

export async function saveSprintPrefs(next: SprintPrefs): Promise<void> {
  current = next;
  loaded = true;
  for (const l of listeners) l();
  await setItem(SPRINT_KEY, JSON.stringify(next));
}

export const startSprint = (targetDate: string, length: SprintLength, today: string): Promise<void> =>
  saveSprintPrefs({ targetDate, length, startedOn: today, history: [] });
export const endSprint = (): Promise<void> => saveSprintPrefs(NO_SPRINT);
export const noteReadiness = (today: string, readiness: number): Promise<void> | void => {
  const history = recordSnapshot(current.history, today, readiness);
  if (JSON.stringify(history) !== JSON.stringify(current.history)) return saveSprintPrefs({ ...current, history });
};

export function useSprintPrefs(): { prefs: SprintPrefs; loaded: boolean } {
  const prefs = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      void load();
      return () => listeners.delete(l);
    },
    () => current,
    () => NO_SPRINT,
  );
  return { prefs, loaded };
}
